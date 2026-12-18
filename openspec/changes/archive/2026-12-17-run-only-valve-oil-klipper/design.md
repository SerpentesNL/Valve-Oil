## Context

Before this change, `vo_klipper_launch.py` started QIDI's Klipper when the choice file didn't name Valve Oil's, when the tree no longer matched its marker (firmware, QIDI's compiled modules, or the tree's own files), after three starts without a ready acknowledgement, on any launcher error, while an installer run held it, and while Valve Oil's QIDI firmware update was pending. The installer held QIDI's Klipper when Valve Oil's was running but not ready, because an install needs a ready Klipper for saved variables, and the run might be what repairs it.

Without QIDI's Klipper, each of those cases needs another way for the printer to start and recover.

## Decisions

### D1. The launcher always starts Valve Oil's Klipper

The launcher replaces QIDI's `klippy.py` in the arguments with the tree's and starts it. Any argument ending in `klippy/klippy.py` counts, so a changed `klipper.env` path still starts the tree. With none, it puts the tree's `klippy.py` first. Building the command can't fail on the printer's state, and the checks that once chose a tree now run only to record a problem. An error in them is recorded as a problem and the tree still starts.

The tree carries its own copies of QIDI's compiled modules, so it starts after QIDI's files change. When its marker, firmware, QIDI's modules, or its own files no longer match, the start's record says which. `vo_klipper` then raises a printer warning to install Valve Oil again, which the hourly reconcile and any install repair. When the tree's `klippy.py` is gone, Python fails, systemd restarts the unit, and the record says it isn't installed. Only an install puts it back (D3).

The start record keeps the launch id and the starts in a row without a ready acknowledgement, counted afresh when the tree is installed again, for D3.

### D2. Install refuses where it can't install the tree

Before it changes anything, an install or update checks what the tree step would find. That covers a package with a tree, firmware with a module list, QIDI's live modules matching it, `klipper.service` as the launcher knows it, and `~/vo-klipper` absent or Valve Oil's. When one fails, it stops with the reason. For changed modules it also writes the modules report and the issue link it already gave. On an older firmware this release updates from, the QIDI firmware update starts first as before. When the update can't start, the install refuses rather than installing for the old firmware. An earlier release's installation keeps running what it ran.

The hourly reconcile still meets these cases when the firmware or modules change under an installation. It reports them and leaves the installed tree, which the launcher keeps starting.

### D3. Halted repair installs the tree before the restart

A Klipper counts as not ready for the repair when Moonraker reports it in error or shut down. It also counts when neither Moonraker nor Klipper's API socket can reach it and the launcher's record shows at least three starts in a row without a ready acknowledgement. A Klipper that never became ready since it last started can't be printing. A Klipper that's only starting is waited for as before.

The halted install writes the configuration first, as before. It then applies the host changes, Valve Oil's Klipper among them, and restarts Klipper and waits for ready inside the host transaction, before the transaction commits. When Klipper still isn't ready, the host transaction puts back every host change (the tree returns from its `previous` folder), the install puts its configuration back, and the run fails as before. When it is ready, the host changes commit with the configuration, and saved variables are verified and initialized as before. Valve Oil's Klipper from a broken release, a damaged tree, or a tree for the earlier firmware is thus replaced before Klipper has to start.

A Klipper restarted on a board left shut down gets a firmware restart, as the installer hold did, because the Smart 5's mainboard stays shut down across a service restart.

The automatic update's once-more install over a halted Klipper also takes Valve Oil's Klipper failing to start, since a failed update may have left it so. It still leaves a Klipper shut down to the operator, because a heater or board fault shuts Klipper down and a restart nobody watches would hide it.

### D4. QIDI firmware update

The update's install step starts Klipper and Moonraker as before. The launcher starts Valve Oil's Klipper from the earlier firmware, whose tree carries that firmware's QIDI modules. The installer then runs over it. If that Klipper is ready, the install is a normal one that installs the tree for the new firmware and restarts Klipper. If not, it is the halted repair of D3. A printer updated from firmware with no tree, such as the Max 4's `01.01.06.0x`, has no drop-in yet, so `klipper.service` starts QIDI's command until the install adds the tree.

### D5. The status service and Valve Oil UI

The status service drops `POST api/klipper`, the choice, and the launcher's `--check`, with its fingerprint cache. Its `klipper` status reports the running Klipper's version and the problem the launcher recorded, read from the start record. The support summary prints them. Valve Oil UI drops Settings → Klipper. The printer warning reaches both Valve Oil UI and the VO screen. The VO screen had no Klipper setting.

## Risks

- A tree from earlier firmware running on new firmware's configuration and boards could misbehave until the install replaces it. The firmware updates Valve Oil delivers keep the board versions within a firmware line, and the install follows at once.
- A crash loop that systemd stops restarting leaves Klipper down. The install's restart goes through Moonraker's service restart, which starts it again.
