## Context

QIDI ships the Q2C as a printer of its own, with its own package and system package, `qd-q2c-system`. What it runs is the Q2's. Its Klipper tree and board images are the Q2's byte for byte, and its stock config differs from the Q2's only where the chamber heater was.

## Decisions

**A printer entry of its own that points at the Q2's macros.** A printer entry has one SOC file prefix, and the installer, the USB drive image, the restore sets, and the update folder restore all key on it. The `q2c` entry has its own prefix, firmware keys, snapshot, and restore set, and names `installer/klipper/printers/q2/` as its macro folder. Code that knows the Q2 by its SOC prefix or firmware key prefix, the Box monitor's layout choice, now knows both. A firmware variant under the `q2` entry would have needed a second prefix on one printer and a different system package per firmware.

**Shared patches by stock text.** Every stock section a Q2 guarded patch targets has the same text on the Q2C except `PAUSE`, so the Q2C's firmware key joins those variants, and `PAUSE` gets a variant with the Q2C's hash.

**The app's sites found from the Q2's.** QIDI built the Q2C's `qidiclient` from the Q2's source, 12,320 bytes smaller. Each Q2 site was found in the Q2C's build by the code around it with PC-relative fields masked, and only one place matched. Where several identical template copies matched, the copy was picked by its place in the same run of copies, which both builds lay out alike. Branches and address loads in the patched bytes point at the same code and data in the Q2C build as in the Q2's. The Q2C's earlier forms are none, since no release patched it.

## Risks

- No Q2C has run this release. The Q2C is community-supported, and its owners report what they find.
