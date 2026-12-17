// The shapes in CONTRACT.md sections 4 to 7, as types. Times are seconds on the note's own clock.

export type Word = { t: string; a: number; b: number; kind: "word" | "sound" };
export type Stage = "arriving" | "sounding" | "hearing" | "writing" | "ready" | "plain";
export type Source = "sample" | "hold" | "file" | "share";

// Its own small sound, and where it sits in the note. url is "" until it is made from a stored blob.
export type Clip = { url: string; a: number; b: number };
export type End = { says: string; words: number[] | null; colour: string | null };
export type Wall = { side: "before" | "after" | "on"; at: string; by: "her" | "place"; text: string; from?: number; to?: number; clip?: Clip };
export type Branch = { var: string; is: "a" | "b" };

type PieceBase = {
  id: string;
  words: number[]; // exactly as in the program: the key for usePiece
  from: number; to: number; text: string; // what to print: words[from..to]
  voice: [number, number]; // first word to last, what the number counts
  clip: Clip; // what to play, a little wider
  when: Branch | null; // a branch: only there after that end
  var: string | null; // "$pot"; null on Keep and Gold
  sentences?: Record<string, string>; // every sentence this piece can send
};
export type ForkPiece = PieceBase & { type: "Fork"; ends: { a: End; b: End } };
export type SlidePiece = PieceBase & { type: "Slide"; unit: "time" | "day"; says: string; rail: string[]; walls: Wall[]; place: { text: string; from: number; to: number } | null };
export type BeadsPiece = PieceBase & { type: "Beads"; says: string; none: string; names: { text: string; from: number; to: number }[] };
export type KeepPiece = PieceBase & { type: "Keep" };
export type GoldPiece = PieceBase & { type: "Gold" };
export type Piece = ForkPiece | SlidePiece | BeadsPiece | KeepPiece | GoldPiece;
export type Ask = ForkPiece | SlidePiece | BeadsPiece;

export type Hours = { piece: string; name: string; day: string; opens: string | null; closes: string | null };
export type Answers = Record<string, unknown>;

export type Note = {
  v: 1; id: string;
  person: { id: string; name: string | null };
  source: Source;
  receivedAt: string; // ISO
  stage: Stage;
  why?: Plain; // only with stage "plain"; for us, never printed

  audio: { url: string; type: string; bytes: number };
  duration: number;
  words: Word[];
  fps: 50;
  loud: number[]; // 0-100, 100 is her own loud, 0 is 45 dB under it
  pitch: number[]; // Hz, 0 where she makes no note
  voice: { low: number; mid: number; high: number };
  tone: Clip | null;

  program: string;
  pieces: Piece[];
  holds: boolean;
  seconds: number;

  hours: Hours | null;
  cost: { hearing: number; hours: number }; // US dollars, from the bill
  answers: Answers;
  back: string[];
  kept: string[];
  sentAt: string | null;
};

export type Plain = "quiet" | "long" | "spent" | "unheard" | "unwritten";

// ---- the stream from POST /api/note, one JSON object per line ----
// A clip on the wire carries its sound as base64 WAV instead of a url.
export type WireClip = { wav: string; a: number; b: number };
export type WirePiece = Omit<Piece, "clip" | "walls"> & { clip: WireClip; walls?: (Omit<Wall, "clip"> & { clip?: WireClip })[] };
export type NoteEvent =
  | { e: "sound"; audio: string; type: "audio/mp4"; bytes: number; duration: number }
  | { e: "line"; fps: 50; loud: number[]; pitch: number[]; voice: Note["voice"]; tone: WireClip | null }
  | { e: "heard"; words: Word[]; cost: { hearing: number } }
  | { e: "screen"; program: string; pieces: WirePiece[]; holds: boolean; seconds: number }
  | { e: "hours"; hours: Hours; cost: { hours: number } }
  | { e: "plain"; why: Plain }
  | { e: "end" };
