// shared race state: the game writes it every frame, the HUD reads it
export const race = {
    speed: 0,      // current speed (units per second)
    nextCp: 0,     // index of the next checkpoint to reach (0 = start line)
    lapStart: 0,   // time the current lap started (0 = not started yet)
    lastLap: 0,    // last lap time in ms
    bestLap: 0,    // best lap time in ms
    laps: 0,       // completed laps
}