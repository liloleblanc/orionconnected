# ADS-B receiver on the home PC

A USB ADS-B stick (RTL2832U with an R820T tuner, USB id `0bda:2838`) and an
antenna on the streaming PC. `readsb` decodes 1090 MHz and writes JSON to
`/run/fids-receiver/`. That is all this unit does; the planes map is a
separate unit (`../rx-push/`).

* **Nothing leaves the PC from this unit.** It has no network at all
  (`PrivateNetwork=yes`): no port, no web server, no feed to any network.
* **The position of the antenna is stored nowhere.** readsb gets no latitude or
  longitude. Airborne positions decode from message pairs without one; surface
  positions decode only for an aircraft already heard in the air.
* **The streams come first.** Low CPU and disk weight, 512 MB at most, a
  throwaway user, one device.
* **No power on the antenna socket.** The bias-tee code is not compiled in.
* **A fixed gain (48.0 dB).** Automatic gain changed the tuner gain hundreds of
  times a day, and on this stick about one change in three failed (the tuner
  stalled its I2C writes, libusb `-9`); one failed switch left it nearly deaf.
* **Back within seconds when the USB link drops.** A run that held is started
  again at once; see below.
* **A watchdog wakes it when the stick goes quiet.** See below.

## Install

```
sudo bash install.sh
```

It installs Ubuntu packages (`rtl-sdr`, a C compiler and four development
packages), keeps Ubuntu from using the stick as a TV tuner
(`/etc/modprobe.d/adsb-stick.conf`), builds readsb 3.16.21 from one pinned
commit and starts `fids-receiver`. `sudo bash install.sh --remove` undoes it
apart from the Ubuntu packages.

Plug the stick into the PC itself, not into a KVM: a KVM takes the stick away
when it switches. A passive USB extension should stay under about 3 m.

## Files

| Path on the PC | From |
|---|---|
| `/opt/fids-receiver/bin/readsb` | built by `bin/receiver-build` |
| `/opt/fids-receiver/bin/receiver-build`, `fids-planes`, `fids-receiver-watchdog`, `fids-receiver-wait` | `bin/` |
| `/etc/systemd/system/fids-receiver.service`, `fids-receiver-watchdog.service`, `fids-receiver-watchdog.timer` | `systemd/` |
| `/var/lib/fids-receiver-watchdog/state.json` | when the watchdog last woke the receiver |
| `/etc/modprobe.d/adsb-stick.conf` | `config/` |
| `/run/fids-receiver/` | `aircraft.json` every second, `stats.json` every 10 seconds |
| `/var/cache/fids-receiver/started` | the time of the last start, for the wait before readsb |
| `/usr/local/bin/fids-planes` | symlink |

## Day to day

| | |
|---|---|
| What it hears now, and the last 15 minutes | `fids-planes` |
| Its messages | `journalctl -u fids-receiver` |
| Is it running | `systemctl status fids-receiver` |
| When the watchdog woke it | `journalctl -u fids-receiver-watchdog` |

## When the stick drops off the USB bus

readsb ends when it loses the stick, and systemd starts it again after 3
seconds. Before readsb, `fids-receiver-wait` runs:

* After a run that lasted a minute or more (the usual case: the USB link
  dropped for a moment and the stick came straight back), readsb starts at
  once, and the map has planes again within seconds.
* After a run that ended by itself within a minute of its start, it waits
  until 30 seconds have passed since that start, so a stick that keeps
  failing is tried twice a minute and the log stays small.
* With the stick unplugged, it waits a minute for it, says so in one line and
  lets readsb try, which ends at once; systemd tries again 3 seconds later:
  about once a minute.

A stop or restart that someone asked for never makes the next start wait, and
the program never keeps readsb from starting: if it cannot run, readsb starts
as before.

Each drop shows in `journalctl -k` as `usb ... USB disconnect`. When the whole
USB hub of a long active extension drops with the stick (two lines, the hub and
the stick behind it), the cause is the cable or its power: a damp or frosted
joint, or too little power at the far end of a long cable.

## The watchdog

When the USB stream from the stick stalls (a disturbed or damp USB joint, the
cold, a long active extension), readsb keeps running and writes an empty list,
so systemd sees nothing wrong and the map shows no planes. `fids-receiver-watchdog`
runs once a minute from `fids-receiver-watchdog.timer` and reads readsb's own
`stats.json`: a minute in which the stick sent no samples at all (a working
stick sends about 2.4 million a second), or two minutes without a new
`aircraft.json`, is a stall. It then stops `fids-receiver`, switches the stick
off and on through its USB `authorized` switch (the same as unplugging it and
plugging it back), and starts `fids-receiver` again. A plain restart was not
enough once: the stick stalled again after 36 seconds.

It never starts a receiver that was stopped on purpose, waits two and a half
minutes after every start, and wakes it at most four times an hour; after that
it holds off and says so in its log, because a stick that keeps stalling needs
someone to look at its cable.

## A new readsb version

Change `VERSION`, `COMMIT` and `SHA256` in `bin/receiver-build` together: the
commit is the one the release tag points to, and the SHA-256 is that of the
archive at that commit, after its content was compared with a git checkout.
Then run `sudo /opt/fids-receiver/bin/receiver-build` and
`sudo systemctl restart fids-receiver`. A build that fails, or a program that
does not say the pinned version, leaves the running one in place.

## The map, and what is not done here

`fids-rx-push` (`../rx-push/`) sends a trimmed copy of what is heard (the
planes' own direct ADS-B positions, never where the antenna is) to the planes
map at <https://acadiecentre.orionconnected.com/>. It reads `/run/fids-receiver/` and
runs whether this unit runs or not.

Sending positions to the boards and feeding any network are not done. The
licence terms of each network and the rules for paid screens are settled first.
