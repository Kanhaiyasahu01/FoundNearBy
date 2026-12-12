/** Records the animated promo, with a short tune made here so no music licence is involved. Browser only. */
import { drawPromo, VIDEO, VIDEO_SECONDS, type PromoArt } from "@/components/promo/draw";

/** MP4 first: WhatsApp and Instagram take it. Some browsers can only write WebM. */
const TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];

/** A gentle arpeggio over four chords. */
function playTune(audio: AudioContext, out: AudioNode): void {
  const chords = [
    [261.6, 329.6, 392],
    [220, 261.6, 329.6],
    [174.6, 220, 261.6],
    [196, 246.9, 293.7],
  ];
  for (let i = 0; i < VIDEO_SECONDS * 3; i += 1) {
    const chord = chords[Math.floor(i / 8) % chords.length];
    const at = audio.currentTime + i / 3;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = "triangle";
    tone.frequency.value = chord[i % chord.length] * (i % 6 < 3 ? 1 : 2);
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
    tone.connect(volume).connect(out);
    tone.start(at);
    tone.stop(at + 0.65);
  }
}

/**
 * Returns the video file. Some browsers say they can write MP4 and then produce an empty file, so an
 * empty result is recorded again in the next format. Each try takes as long as the video.
 */
export async function recordPromo(canvas: HTMLCanvasElement, art: PromoArt): Promise<Blob> {
  for (const type of TYPES.filter((candidate) => window.MediaRecorder?.isTypeSupported(candidate))) {
    const file = await recordAs(type, canvas, art);
    if (file.size > 0) return file;
  }
  throw new Error("This browser cannot record video. Try Chrome or Safari.");
}

/** Plays the whole video once onto `canvas` and records it as `type`. */
async function recordAs(type: string, canvas: HTMLCanvasElement, art: PromoArt): Promise<Blob> {
  canvas.width = VIDEO.width;
  canvas.height = VIDEO.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the video.");

  const audio = new AudioContext();
  const sound = audio.createMediaStreamDestination();
  const picture = canvas.captureStream(30);
  const recorder = new MediaRecorder(new MediaStream([...picture.getVideoTracks(), ...sound.stream.getAudioTracks()]), {
    mimeType: type,
    videoBitsPerSecond: 6_000_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));

  drawPromo(ctx, art, 0);
  recorder.start();
  playTune(audio, sound);
  const started = performance.now();
  await new Promise<void>((resolve) => {
    const frame = () => {
      const t = (performance.now() - started) / 1000;
      drawPromo(ctx, art, Math.min(t, VIDEO_SECONDS));
      if (t < VIDEO_SECONDS) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });
  recorder.stop();
  await stopped;
  picture.getTracks().forEach((track) => track.stop());
  await audio.close();
  return new Blob(chunks, { type: type.split(";")[0] });
}
