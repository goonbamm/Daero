"""Package test: preserve source bytes, count dictionary and record framing.
Request strings remain external, supplied in the same order during unpacking.
"""
import hashlib
import json
import struct
import sys
import zlib
from pathlib import Path
from codec import PHRASE, encode, decode


def pack(rows):
    book = Path('book.json').read_bytes()
    phrases = {s: PHRASE+i for i, s in enumerate(json.loads(book))}
    table = zlib.compress(book, 9)
    data = bytearray(b'DSR1'+struct.pack('<II',len(table),len(rows))+table)
    for row in rows:
        wire = encode(row['src'],row['text'],phrases)
        data.extend(struct.pack('<I',len(wire)))
        data.extend(wire)
    return bytes(data)+hashlib.sha256(data).digest()


def unpack(blob, texts):
    data = blob[:-32]
    if blob[-32:] != hashlib.sha256(data).digest() or data[:4]!=b'DSR1':
        raise ValueError('Invalid archive')
    size,n = struct.unpack_from('<II',data,4)
    if n!=len(texts):
        raise ValueError('Incorrect row count')
    offset=12+size
    book=json.loads(zlib.decompress(data[12:offset]))
    for text in texts:
        length, = struct.unpack_from('<I',data,offset)
        offset+=4
        end=offset+length
        if end>len(data):
            raise ValueError('Truncated record')
        yield decode(data[offset:end],text,book)
        offset=end
    if offset!=len(data):
        raise ValueError('Extra bytes')


if __name__=='__main__':
    rows=list(map(json.loads,open('../forms/pilot.jsonl')))
    for name in ['dev','items']:
        rows.extend(json.load(open('../instant/'+name+'.json')))
    path=Path('apps.dsr')
    requests=Path('requests.json')
    if '--pack' in sys.argv:
        path.write_bytes(pack(rows))
        requests.write_text(json.dumps([x['text'] for x in rows],ensure_ascii=False))
    sources=list(unpack(path.read_bytes(),json.loads(requests.read_bytes())))
    assert len(sources)==len(rows)
    for s,r in zip(sources,rows):
        assert s.encode('utf8')==r['src'].encode('utf8')
    before=sum(len(s.encode('utf8')) for s in sources)
    print(len(rows),before,path.stat().st_size,1-path.stat().st_size/before)
    print('External request bytes',requests.stat().st_size)
