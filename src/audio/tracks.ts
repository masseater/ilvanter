export interface Track {
  files: string[];
  lead: number;
  length: number;
  fade: number;
  resume: boolean;
}

export const MUSIC = {
  title: { files: ["title"], lead: 0.25, length: 111.77277083333334, fade: 1.2, resume: false },
  hub: { files: ["hub"], lead: 0.25, length: 87.526375, fade: 1.0, resume: true },
  scene: { files: ["scene"], lead: 0.25, length: 92.3174375, fade: 1.5, resume: true },
  route: { files: ["route"], lead: 0.25, length: 76.8, fade: 1.0, resume: true },
  battle: { files: ["battle-1", "battle-2"], lead: 0.25, length: 80.0, fade: 0.3, resume: false },
  tension: { files: ["tension"], lead: 0.25, length: 83.47827083333334, fade: 0.8, resume: false },
  boss: { files: ["boss-1", "boss-2"], lead: 0.25, length: 87.27272916666666, fade: 0.2, resume: false },
  end: { files: ["end"], lead: 0.25, length: 102.92547916666666, fade: 1.2, resume: false },
  over: { files: ["over"], lead: 0.25, length: 64.9665, fade: 1.5, resume: false },
} satisfies Record<string, Track>;

export const SPRITE = {
  mark: 0.10005,
  fixed: ["stone", "extract", "rank", "call", "turn"] as string[],
  at: {
    click: [
      [0.6, 0.1156],
      [0.8356, 0.1042],
      [1.0598, 0.1126],
    ],
    hover: [
      [1.2923, 0.0912],
      [1.5035, 0.0909],
      [1.7144, 0.0895],
    ],
    shot: [
      [1.9239, 0.9274],
      [2.9713, 0.8159],
      [3.9072, 0.9169],
      [4.9442, 0.7795],
    ],
    cannon: [
      [5.8436, 1.7424],
      [7.706, 1.6812],
      [9.5071, 1.6437],
    ],
    melee: [
      [11.2709, 0.6744],
      [12.0653, 0.7005],
      [12.8858, 0.846],
      [13.8519, 0.7286],
    ],
    hit: [
      [14.7005, 0.5658],
      [15.3862, 0.589],
      [16.0953, 0.5484],
      [16.7637, 0.5011],
      [17.3848, 0.5346],
    ],
    miss: [
      [18.0394, 0.6229],
      [18.7824, 0.647],
      [19.5494, 0.6024],
    ],
    step: [
      [20.2718, 0.2399],
      [20.6317, 0.2534],
      [21.0052, 0.2132],
      [21.3384, 0.269],
      [21.7274, 0.2138],
      [22.0612, 0.2206],
    ],
    tide: [
      [22.4018, 3.0021],
      [25.5239, 2.6755],
    ],
    stone: [
      [28.3194, 2.2586],
      [30.698, 2.2205],
    ],
    pickup: [
      [33.0385, 0.8059],
      [33.9644, 0.8681],
      [34.9525, 0.7579],
    ],
    extract: [[35.8304, 1.7112]],
    down: [
      [37.6616, 1.8505],
      [39.6321, 1.7974],
      [41.5495, 1.7973],
    ],
    seal: [
      [43.4668, 0.1946],
      [43.7814, 0.2014],
      [44.1028, 0.1946],
    ],
    deny: [[44.4174, 0.2635]],
    turn: [[44.8009, 1.384]],
    call: [
      [46.3049, 3.5375],
      [49.9624, 3.7549],
    ],
    mend: [[53.8373, 0.9671]],
    rank: [[54.9244, 2.8158]],
  } as {
    [
      K in
        | "click"
        | "hover"
        | "shot"
        | "cannon"
        | "melee"
        | "hit"
        | "miss"
        | "step"
        | "tide"
        | "stone"
        | "pickup"
        | "extract"
        | "down"
        | "seal"
        | "deny"
        | "turn"
        | "call"
        | "mend"
        | "rank"
    ]: [number, number][];
  },
};
