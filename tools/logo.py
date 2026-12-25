"""Genera el logo en pixel art (sin dependencias): build/icon.png, build/icon.ico y el PNG de la app."""
import struct, zlib

VIOLET, DARK, BG, WHITE, INK, AMBER = (109,40,217), (76,29,149), (244,242,248), (255,255,255), (31,26,43), (245,158,11)
N = 32
grid = [[None] * N for _ in range(N)]

def rect(x0, y0, x1, y1, color):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            grid[y][x] = color

# Fondo redondeado
rect(0, 0, 31, 31, VIOLET)
for x, y in [(0,0),(1,0),(2,0),(0,1),(1,1),(0,2)]:
    for px, py in [(x,y),(31-x,y),(x,31-y),(31-x,31-y)]:
        grid[py][px] = None
# Cabeza: monitor
rect(7, 4, 24, 19, INK)
rect(8, 3, 23, 20, INK)
rect(9, 5, 22, 17, BG)
rect(10, 6, 21, 16, DARK)
# Gráfica que sube (impulso)
for x, y in [(11,14),(12,13),(13,12),(14,13),(15,14),(16,12),(17,11),(18,10),(19,9),(20,8)]:
    rect(x, y, x, y + 1, AMBER)
rect(18, 8, 20, 8, AMBER); rect(20, 9, 20, 10, AMBER)
rect(22, 18, 22, 18, AMBER)  # piloto
# Cuello y chaqueta
rect(14, 21, 17, 22, INK)
rect(8, 24, 23, 31, WHITE)
rect(10, 23, 21, 23, WHITE)
rect(14, 23, 17, 31, INK)
rect(13, 23, 13, 26, BG); rect(18, 23, 18, 26, BG)
rect(11, 27, 11, 31, BG); rect(20, 27, 20, 31, BG)

def png(size):
    rows = b''
    for y in range(size):
        rows += b'\x00'
        for x in range(size):
            c = grid[y * N // size][x * N // size]
            rows += bytes(c + (255,)) if c else b'\x00\x00\x00\x00'
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    head = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', head) + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b'')

sizes = [16, 32, 48, 64, 128, 256]
images = [png(s) for s in sizes]
offset = 6 + 16 * len(sizes)
ico = struct.pack('<HHH', 0, 1, len(sizes))
for size, data in zip(sizes, images):
    ico += struct.pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(data), offset)
    offset += len(data)
open('build/icon.ico', 'wb').write(ico + b''.join(images))
open('build/icon.png', 'wb').write(png(512))
open('src/renderer/logo.png', 'wb').write(png(128))
