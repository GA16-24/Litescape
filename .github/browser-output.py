"""Keep concurrent browser diagnostics and CI health verdicts on separate lines."""

import fcntl
import sys

prefix = f"[{sys.argv[1]}] ".encode()
verdicts = ("✔ ".encode(), "✖ ".encode())

# Both workers open this same file independently. Lock only while writing a complete line,
# including the newline, even if the diagnostic is too large for one atomic pipe write.
with open(__file__, "rb") as lock:
    for line in sys.stdin.buffer:
        if not line.startswith(verdicts):
            line = prefix + line
        fcntl.flock(lock, fcntl.LOCK_EX)
        sys.stdout.buffer.write(line if line.endswith(b"\n") else line + b"\n")
        sys.stdout.buffer.flush()
        fcntl.flock(lock, fcntl.LOCK_UN)
