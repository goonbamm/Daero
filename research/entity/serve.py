"""Local-only E5 demo. No transcript logging, static paths only."""
import json
from http.server import HTTPServer,BaseHTTPRequestHandler
from pathlib import Path
import sys
from infer import load
page=Path(sys.argv[1]).read_bytes()
model=load()
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def send(self,kind,data):
        self.send_response(200)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.path!='/':return self.send_error(404)
        self.send('text/html; charset=utf-8',page)
    def do_POST(self):
        if (self.path!='/intent' or self.headers.get('Origin')!=origin or
            self.headers.get('Content-Type')!='application/json'):
            return self.send_error(403)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<4096:raise ValueError
            text=json.loads(self.rfile.read(n))
            if not isinstance(text,str) or len(text)>256:raise ValueError
        except ValueError:
            return self.send_error(400)
        self.send('application/json',json.dumps(model(text)).encode())

server=HTTPServer(('127.0.0.1',int(sys.argv[2]) if len(sys.argv)>2 else 8765),Handler)
origin='http://127.0.0.1:'+str(server.server_port)
print(origin+'/',flush=True)
server.serve_forever()
