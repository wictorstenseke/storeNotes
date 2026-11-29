export const MOTION = { duration: 180, easing: 'ease-out' };

// How long a line stays where it was tapped after being checked or unchecked.
// Moving it at once would slide its neighbours under the finger, and the next
// tap would land on the wrong line. Each new tap restarts the wait. It has to
// outlast the pause between two taps at the same shelf: at one second the
// lines left just as the next tap was on its way, and that tap ticked whatever
// had slid up under it, as many lines down as had just left.
export const SETTLE_MS = 2500;

// A tap this soon after lines moved was aimed at the list as it looked before:
// the slide itself, plus too little time to have seen it and aimed again.
export const AIM_MS = MOTION.duration + 170;
