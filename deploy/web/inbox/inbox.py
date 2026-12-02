"""
Vea's mailbox: church members send a presentation, video or picture for a
service from home, and the church's copy of Vea picks it up ahead of time.

    members   https://vea.valdezapps.com/enviar/#<code>     (site/enviar/)
    Vea       src/main/inbox.ts, with the mailbox's key

Python's standard library only, so the container is the stock image and the
Raspberry Pi installs nothing. nginx forwards /enviar/api/ here (nginx.conf).

A mailbox is one church: a short code the members type (or get in the link)
and a long key that only Vea has. The code can only add files; the key lists,
downloads and deletes them. Mailboxes live in /data/buzones.json, written by
new-buzon.sh, and are re-read when the file changes, so adding one needs no
restart.

Files go up in pieces of at most PART bytes, because Cloudflare refuses a
request body over 100 MB and a sermon video is bigger than that. A file Vea
has downloaded is deleted here; one it never fetches is deleted a couple of
weeks after its date, and a half-sent one after a few hours.

What keeps it from being a free file host: the code, a size cap per file and
per mailbox, an allowlist of file types checked against the file's first bytes,
a floor of free disk, a daily count per visitor, a lockout after wrong codes,
and the fact that nothing here is ever served to a browser.
"""

import datetime as dt
import hashlib
import json
import os
import re
import secrets
import shutil
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

DATA = os.environ.get('BUZON_DATA', '/data')
PORT = int(os.environ.get('BUZON_PORT', '8080'))
MB = 1024 * 1024
MAX_FILE = int(os.environ.get('BUZON_MAX_FILE_MB', '1024')) * MB
MAX_MAILBOX = int(os.environ.get('BUZON_MAX_MAILBOX_MB', '8192')) * MB
MIN_FREE = int(os.environ.get('BUZON_MIN_FREE_MB', '2048')) * MB
PART = 16 * MB
UPLOADS_PER_DAY = int(os.environ.get('BUZON_UPLOADS_PER_DAY', '40'))
WRONG_CODES_PER_HOUR = 10
KEEP_DAYS_AFTER = 14
PARTIAL_HOURS = 6

PREFIX = '/enviar/api'

# What Vea can show, and how each kind of file starts.
TYPES = {
    'pptx': 'zip', 'ppsx': 'zip', 'pptm': 'zip', 'odp': 'zip',
    'ppt': 'ole', 'pps': 'ole',
    'pdf': 'pdf',
    'jpg': 'jpg', 'jpeg': 'jpg', 'png': 'png', 'gif': 'gif', 'webp': 'webp',
    'mp4': 'mp4', 'm4v': 'mp4', 'mov': 'mp4', 'webm': 'webm',
}


def looks_like(kind, head):
    if kind == 'zip':
        return head.startswith(b'PK\x03\x04')
    if kind == 'ole':
        return head.startswith(b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1')
    if kind == 'pdf':
        return head.startswith(b'%PDF')
    if kind == 'jpg':
        return head.startswith(b'\xff\xd8\xff')
    if kind == 'png':
        return head.startswith(b'\x89PNG\r\n\x1a\n')
    if kind == 'gif':
        return head.startswith(b'GIF8')
    if kind == 'webp':
        return head[:4] == b'RIFF' and head[8:12] == b'WEBP'
    if kind == 'mp4':
        return head[4:8] in (b'ftyp', b'moov', b'mdat', b'wide', b'free', b'skip')
    if kind == 'webm':
        return head.startswith(b'\x1a\x45\xdf\xa3')
    return False


lock = threading.Lock()


# ── Mailboxes ────────────────────────────────────────────────────────────────

_boxes = {'mtime': None, 'list': []}


def mailboxes():
    path = os.path.join(DATA, 'buzones.json')
    try:
        mtime = os.stat(path).st_mtime
    except OSError:
        return []
    if mtime != _boxes['mtime']:
        try:
            with open(path, encoding='utf-8') as f:
                raw = json.load(f)
            found = []
            for box in raw.get('buzones', []):
                code, key = str(box.get('codigo', '')), str(box.get('clave', ''))
                if len(code) >= 6 and len(key) >= 32:
                    found.append({
                        'nombre': str(box.get('nombre', ''))[:80],
                        'codigo': code,
                        'clave': key,
                        'id': hashlib.sha256(key.encode()).hexdigest()[:16],
                    })
            _boxes['list'] = found
            _boxes['mtime'] = mtime
        except (OSError, ValueError) as err:
            log('could not read buzones.json: %s' % err)
    return _boxes['list']


def fold_code(code):
    return re.sub(r'[^A-Z0-9]', '', (code or '').upper())


def by_code(code):
    want = fold_code(code)
    if len(want) < 6:
        return None
    for box in mailboxes():
        if secrets.compare_digest(fold_code(box['codigo']), want):
            return box
    return None


def by_key(key):
    key = (key or '').strip()
    if len(key) < 32:
        return None
    for box in mailboxes():
        if secrets.compare_digest(box['clave'], key):
            return box
    return None


def box_dir(box):
    return os.path.join(DATA, 'archivos', box['id'])


# ── Abuse limits, per visitor, in memory ─────────────────────────────────────

_wrong = {}    # ip -> [times]
_started = {}  # ip -> [times]


def recent(table, ip, window):
    now = time.time()
    times = [t for t in table.get(ip, []) if now - t < window]
    table[ip] = times
    return times


def note(table, ip):
    table.setdefault(ip, []).append(time.time())


# ── Files on disk ────────────────────────────────────────────────────────────
#
#   archivos/<mailbox>/<id>/info.json   who, for which day, what file, state
#   archivos/<mailbox>/<id>/archivo     the bytes (".part" while arriving)

ID_RE = re.compile(r'^[A-Za-z0-9_-]{16,40}$')


def read_info(folder):
    try:
        with open(os.path.join(folder, 'info.json'), encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def write_info(folder, info):
    tmp = os.path.join(folder, 'info.json.tmp')
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(info, f, ensure_ascii=False)
    os.replace(tmp, os.path.join(folder, 'info.json'))


def entries(box):
    root = box_dir(box)
    try:
        names = os.listdir(root)
    except OSError:
        return []
    out = []
    for name in names:
        info = read_info(os.path.join(root, name))
        if info:
            out.append((os.path.join(root, name), info))
    return out


def used_bytes(box):
    return sum(info.get('tamano', 0) for _, info in entries(box))


def clean_name(raw):
    base = os.path.basename((raw or '').replace('\\', '/'))
    base = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '', base).strip(' .')
    return base[:120]


def cleanup():
    today = dt.date.today()
    for box in mailboxes():
        for folder, info in entries(box):
            age_h = (time.time() - info.get('creado', 0)) / 3600
            stale = info.get('estado') != 'listo' and age_h > PARTIAL_HOURS
            try:
                past = (today - dt.date.fromisoformat(info.get('fecha', ''))).days > KEEP_DAYS_AFTER
            except ValueError:
                past = True
            if stale or past:
                shutil.rmtree(folder, ignore_errors=True)
                log('removed %s (%s)' % (os.path.basename(folder), 'incompleto' if stale else 'vencido'))


def cleanup_loop():
    while True:
        try:
            with lock:
                cleanup()
        except Exception as err:  # never let the sweeper die
            log('cleanup failed: %s' % err)
        time.sleep(3600)


def log(message):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), message, flush=True)


# ── HTTP ─────────────────────────────────────────────────────────────────────

class Handler(BaseHTTPRequestHandler):
    server_version = 'vea-buzon'
    sys_version = ''
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *args):
        pass

    # helpers

    def ip(self):
        return self.headers.get('X-Real-IP') or self.client_address[0]

    def send(self, code, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def fail(self, code, message):
        self.send(code, {'error': message})

    def drain(self):
        length = int(self.headers.get('Content-Length') or 0)
        while length > 0:
            got = self.rfile.read(min(length, 65536))
            if not got:
                break
            length -= len(got)

    def body_json(self, limit=4096):
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0 or length > limit:
            self.drain()
            return None
        try:
            return json.loads(self.rfile.read(length).decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            return None

    def route(self):
        url = urlparse(self.path)
        if not url.path.startswith(PREFIX):
            return None, [], {}
        parts = [unquote(p) for p in url.path[len(PREFIX):].split('/') if p]
        return url, parts, parse_qs(url.query)

    def member(self, code):
        """The mailbox for a member's code, counting wrong guesses."""
        ip = self.ip()
        if len(recent(_wrong, ip, 3600)) >= WRONG_CODES_PER_HOUR:
            return None, (429, 'Demasiados intentos. Espere una hora y vuelva a probar.')
        box = by_code(code)
        if not box:
            note(_wrong, ip)
            return None, (403, 'Ese código no es de ninguna iglesia. Revíselo con quien se lo dio.')
        return box, None

    def vea(self):
        return by_key(self.headers.get('X-Vea-Buzon'))

    # verbs

    def do_GET(self):
        url, parts, query = self.route()
        if url is None:
            return self.fail(404, 'No existe.')
        # The page checks a code before showing the form.
        if parts == ['buzon']:
            box, err = self.member((query.get('codigo') or [''])[0])
            if err:
                return self.fail(*err)
            return self.send(200, {'nombre': box['nombre'], 'maxMb': MAX_FILE // MB, 'tipos': sorted(TYPES)})
        box = self.vea()
        if not box:
            return self.fail(401, 'Clave incorrecta.')
        if parts == ['recibidos']:
            with lock:
                files = [
                    {k: info.get(k) for k in ('id', 'nombre', 'fecha', 'nota', 'archivo', 'tamano', 'enviado')}
                    for _, info in entries(box)
                    if info.get('estado') == 'listo'
                ]
            files.sort(key=lambda f: f.get('enviado') or '')
            return self.send(200, {'nombre': box['nombre'], 'codigo': box['codigo'], 'archivos': files})
        if len(parts) == 2 and parts[0] == 'recibidos' and ID_RE.match(parts[1]):
            return self.download(box, parts[1])
        self.fail(404, 'No existe.')

    def do_POST(self):
        url, parts, _ = self.route()
        if url is None:
            self.drain()
            return self.fail(404, 'No existe.')
        if parts == ['subidas']:
            return self.start()
        if len(parts) == 3 and parts[0] == 'subidas' and parts[2] == 'listo' and ID_RE.match(parts[1]):
            self.drain()
            return self.complete(parts[1])
        self.drain()
        self.fail(404, 'No existe.')

    def do_PUT(self):
        url, parts, query = self.route()
        if url is not None and len(parts) == 2 and parts[0] == 'subidas' and ID_RE.match(parts[1]):
            return self.piece(parts[1], (query.get('desde') or [''])[0])
        self.drain()
        self.fail(404, 'No existe.')

    def do_DELETE(self):
        url, parts, _ = self.route()
        self.drain()
        box = self.vea()
        if url is None or not box:
            return self.fail(401, 'Clave incorrecta.')
        if len(parts) == 2 and parts[0] in ('recibidos', 'subidas') and ID_RE.match(parts[1]):
            folder = os.path.join(box_dir(box), parts[1])
            with lock:
                shutil.rmtree(folder, ignore_errors=True)
            return self.send(200, {'ok': True})
        self.fail(404, 'No existe.')

    # members

    def start(self):
        body = self.body_json()
        if not isinstance(body, dict):
            return self.fail(400, 'Faltan datos.')
        box, err = self.member(body.get('codigo'))
        if err:
            return self.fail(*err)

        sender = re.sub(r'\s+', ' ', str(body.get('nombre') or '')).strip()[:60]
        if not sender:
            return self.fail(400, 'Escriba su nombre.')
        nota = re.sub(r'\s+', ' ', str(body.get('nota') or '')).strip()[:200]
        try:
            day = dt.date.fromisoformat(str(body.get('fecha') or ''))
        except ValueError:
            return self.fail(400, 'Elija el día del culto.')
        today = dt.date.today()
        if day < today - dt.timedelta(days=1) or day > today + dt.timedelta(days=120):
            return self.fail(400, 'Elija un día entre hoy y los próximos cuatro meses.')
        name = clean_name(body.get('archivo'))
        ext = name.rsplit('.', 1)[-1].lower() if '.' in name else ''
        if ext not in TYPES:
            return self.fail(415, 'Vea muestra PowerPoint, PDF, videos (MP4, MOV, WEBM) e imágenes (JPG, PNG). Este archivo no es de ese tipo.')
        try:
            size = int(body.get('tamano'))
        except (TypeError, ValueError):
            size = 0
        if size <= 0:
            return self.fail(400, 'El archivo está vacío.')
        if size > MAX_FILE:
            return self.fail(413, 'El archivo pasa de %d MB. Envíe una versión más liviana.' % (MAX_FILE // MB))

        ip = self.ip()
        with lock:
            if len(recent(_started, ip, 86400)) >= UPLOADS_PER_DAY:
                return self.fail(429, 'Ya envió muchos archivos hoy. Pruebe mañana.')
            if used_bytes(box) + size > MAX_MAILBOX:
                return self.fail(507, 'El buzón de la iglesia está lleno. Avise al encargado de la proyección.')
            os.makedirs(box_dir(box), exist_ok=True)
            if shutil.disk_usage(box_dir(box)).free - size < MIN_FREE:
                return self.fail(507, 'No hay espacio para este archivo ahora. Avise al encargado de la proyección.')
            note(_started, ip)
            upload_id = secrets.token_urlsafe(18)
            folder = os.path.join(box_dir(box), upload_id)
            os.makedirs(folder)
            open(os.path.join(folder, 'archivo.part'), 'wb').close()
            write_info(folder, {
                'id': upload_id, 'nombre': sender, 'fecha': day.isoformat(), 'nota': nota,
                'archivo': name, 'tipo': TYPES[ext], 'tamano': size, 'recibido': 0,
                'estado': 'subiendo', 'creado': time.time(), 'ip': ip,
            })
        log('start %s %s %d bytes for %s' % (box['id'], ext, size, day))
        self.send(200, {'id': upload_id, 'parte': PART})

    def upload_for(self, upload_id):
        box = by_code(self.headers.get('X-Codigo'))
        if not box:
            return None, None, None
        folder = os.path.join(box_dir(box), upload_id)
        info = read_info(folder)
        return box, folder, info

    def piece(self, upload_id, offset):
        length = int(self.headers.get('Content-Length') or 0)
        box, folder, info = self.upload_for(upload_id)
        if not info or info.get('estado') != 'subiendo':
            self.drain()
            return self.fail(404, 'Ese envío ya no existe. Vuelva a elegir el archivo.')
        try:
            offset = int(offset)
        except ValueError:
            offset = -1
        if offset != info['recibido']:
            self.drain()
            return self.send(409, {'error': 'Fuera de orden.', 'recibido': info['recibido']})
        if length <= 0 or length > PART or offset + length > info['tamano']:
            self.drain()
            return self.fail(413, 'El archivo es más grande de lo que dijo.')
        path = os.path.join(folder, 'archivo.part')
        got = 0
        with open(path, 'r+b') as f:
            f.seek(offset)
            f.truncate()
            while got < length:
                chunk = self.rfile.read(min(length - got, 262144))
                if not chunk:
                    break
                f.write(chunk)
                got += len(chunk)
        if got != length:
            return self.fail(400, 'Se cortó el envío.')
        with lock:
            info = read_info(folder) or info
            info['recibido'] = offset + length
            write_info(folder, info)
        self.send(200, {'recibido': info['recibido']})

    def complete(self, upload_id):
        box, folder, info = self.upload_for(upload_id)
        if not info:
            return self.fail(404, 'Ese envío ya no existe. Vuelva a elegir el archivo.')
        if info.get('estado') == 'listo':
            return self.send(200, {'ok': True})
        part = os.path.join(folder, 'archivo.part')
        if info['recibido'] != info['tamano'] or os.path.getsize(part) != info['tamano']:
            return self.fail(400, 'Falta parte del archivo. Vuelva a enviarlo.')
        with open(part, 'rb') as f:
            head = f.read(16)
        if not looks_like(info['tipo'], head):
            shutil.rmtree(folder, ignore_errors=True)
            return self.fail(415, 'Ese archivo no es lo que dice su nombre. Ábralo y guárdelo de nuevo antes de enviarlo.')
        os.replace(part, os.path.join(folder, 'archivo'))
        with lock:
            info['estado'] = 'listo'
            info['enviado'] = dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
            write_info(folder, info)
        log('done %s %s' % (box['id'], upload_id))
        self.send(200, {'ok': True})

    # Vea

    def download(self, box, upload_id):
        folder = os.path.join(box_dir(box), upload_id)
        info = read_info(folder)
        path = os.path.join(folder, 'archivo')
        if not info or info.get('estado') != 'listo' or not os.path.exists(path):
            return self.fail(404, 'Ya no está.')
        size = os.path.getsize(path)
        start = 0
        match = re.match(r'bytes=(\d+)-$', self.headers.get('Range') or '')
        if match and int(match.group(1)) < size:
            start = int(match.group(1))
        self.send_response(206 if start else 200)
        self.send_header('Content-Type', 'application/octet-stream')
        self.send_header('Content-Length', str(size - start))
        if start:
            self.send_header('Content-Range', 'bytes %d-%d/%d' % (start, size - 1, size))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        with open(path, 'rb') as f:
            f.seek(start)
            shutil.copyfileobj(f, self.wfile, 262144)


def new_mailbox(name):
    """`python inbox.py nuevo "Iglesia Central"`: add a mailbox and print what to share."""
    path = os.path.join(DATA, 'buzones.json')
    try:
        with open(path, encoding='utf-8') as f:
            raw = json.load(f)
    except (OSError, ValueError):
        raw = {'buzones': []}
    letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # nothing that reads as another
    code = ''.join(secrets.choice(letters) for _ in range(8))
    code = code[:4] + '-' + code[4:]
    key = secrets.token_hex(24)
    raw.setdefault('buzones', []).append({'nombre': name, 'codigo': code, 'clave': key})
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(raw, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)
    print('Buzón:            %s' % name)
    print('Enlace (miembros): https://vea.valdezapps.com/enviar/#%s' % code)
    print('Clave (para Vea):  %s' % key)


def main():
    os.makedirs(os.path.join(DATA, 'archivos'), exist_ok=True)
    threading.Thread(target=cleanup_loop, daemon=True).start()
    server = ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    server.daemon_threads = True
    log('vea-buzon on :%d, %d mailbox(es)' % (PORT, len(mailboxes())))
    server.serve_forever()


if __name__ == '__main__':
    import sys
    if len(sys.argv) >= 3 and sys.argv[1] == 'nuevo':
        new_mailbox(' '.join(sys.argv[2:]).strip()[:80])
    else:
        main()
