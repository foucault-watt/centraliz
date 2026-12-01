# Client de l'instance de test UNIQUEMENT (port 8889). Refuse le port 8888 de la vraie partie.
import socket, sys, time
PORT = 8889
assert PORT != 8888
def send(msg):
    s = socket.create_connection(("127.0.0.1", PORT), timeout=10)
    s.sendall((msg + "<|END|>").encode())
    buf = b""
    while b"<|END|>" not in buf:
        c = s.recv(4096)
        if not c: break
        buf += c
    s.close()
    return buf.decode().replace("<|END|>", "")
def r8(a): return int(send("core.read8,%d" % a))
def r32(a): return int(send("core.read32,%d" % a))
def frame(): return int(send("core.currentFrame"))
def state():
    sb1 = r32(0x03004F58)
    x = r32(sb1) & 0xFFFF; y = (r32(sb1) >> 16) & 0xFFFF
    return dict(f=frame(), cb2=hex(r32(0x03003044)), lock=r8(0x03000F9C), ctx=r8(0x03000EA8),
                av=hex(r8(0x02037078)), x=x, y=y, keys=hex(int(send("core.getKeys"))))
if __name__ == "__main__":
    for cmd in sys.argv[1:]:
        if cmd == "state": print(state())
        elif cmd.startswith("sleep:"): time.sleep(float(cmd[6:]))
        elif cmd.startswith("shot:"): print(send("core.screenshot,/tmp/autorun-test/shots/%s.png" % cmd[5:]))
        else: print(cmd, "->", send(cmd))
