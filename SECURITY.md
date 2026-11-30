# Security policy

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository. Do not open a public issue.

Include what you found, how to reproduce it, and which version you tested. You should get a reply within 7 days.

Only the latest release is supported with security fixes.

## What counts

The mod's web server is meant to answer only the computer it runs on. When the player turns on phone and tablet access, it also answers devices on the local network that paired with the QR code, and only for reading. [#163](https://github.com/GA16-24/Litescape/issues/163) has the threat model. Report it privately if you find a way to:

- read world data or the pairing code from another website, another computer, or a device that hasn't paired;
- change anything (shares, access, notes, Litematica placements, shader packs, settings) from a paired device;
- reach the phone listener from outside the local network, or while phone access is off.

Phone access uses plain HTTP, so someone who can capture traffic on the same network can read the pairing code. That limit is documented in the README and isn't a vulnerability on its own.
