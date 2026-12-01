#!/usr/bin/env bash
# Instance de test isolée : display :99, copies de la ROM et du .sav, config dédiée.
set -eu
T=/tmp/autorun-test
mkdir -p $T/rom $T/home/.config/mgba $T/shots
cp ~/centraliz/game-runner/roms/game.gba $T/rom/game.gba
cp ~/centraliz/game-runner/roms/game.sav $T/rom/game.sav
cat > $T/home/.config/mgba/config.ini <<CFG
[ports.qt]
audioSync=0
videoSync=1
fpsTarget=120
useBios=0
mute=1
CFG
cat > $T/home/.config/mgba/qt.ini <<CFG
[recentScripts]
0=$T/mGBASocketServer.lua
CFG
pgrep -f "Xvfb :99" >/dev/null || setsid nohup Xvfb :99 -screen 0 1024x768x24 >$T/xvfb.log 2>&1 </dev/null &
sleep 2
cd $T
DISPLAY=:99 HOME=$T/home XDG_CONFIG_HOME=$T/home/.config setsid nohup /usr/games/mgba-qt $T/rom/game.gba >$T/mgba.log 2>&1 </dev/null &
sleep 4
pgrep -af "mgba-qt $T" || true
