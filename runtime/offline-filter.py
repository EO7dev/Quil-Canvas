"""Export a native libseccomp socket restriction to a private descriptor."""
import ctypes as c
import errno

lib = c.CDLL("libseccomp.so.2")
lib.seccomp_init.restype = c.c_void_p
ctx = c.c_void_p(lib.seccomp_init(0x7fff0000))  # SCMP_ACT_ALLOW
if not ctx:
    raise RuntimeError("seccomp_init")
for name in (b"socket", b"socketpair", b"io_uring_setup"):
    number = lib.seccomp_syscall_resolve_name(name)
    if number < 0 or lib.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, number, 0):
        raise RuntimeError("unsupported syscall policy")
if lib.seccomp_export_bpf(ctx, 1):
    raise RuntimeError("seccomp_export_bpf")
lib.seccomp_release(ctx)
