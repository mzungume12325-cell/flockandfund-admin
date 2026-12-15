import { acctGet, acctPost } from "../api";
import type { PersonMatch, ReadResult } from "./smartForm";
import type { ReadyPhoto } from "./photo";

// The Api's /accounting/smart routes (SmartPhoto.ts). Reading a photo writes nothing.

export const smartStatus = () => acctGet<{ photoEntry: boolean; bookkeeper?: boolean }>("/smart");

const image = (p: ReadyPhoto) => ({ mediaType: p.mediaType, data: p.data, width: p.width, height: p.height });

export const readPhoto = (kind: "deposit" | "bill", photo: ReadyPhoto) =>
  acctPost<ReadResult>("/smart/read-photo", { kind, image: image(photo), fileName: photo.name });

export const matchPeople = (names: string[]) => acctPost<{ matches: PersonMatch[] }>("/smart/match-people", { names });

/** Keep the photo with the deposit or payment just saved. */
export const keepPhoto = (source: "deposit" | "payment", id: string, photo: ReadyPhoto) =>
  acctPost<{ kept: boolean }>("/smart/photos", { source, id, image: image(photo) });

/** For the "How it's doing" score: how many of the values read from a photo were kept and how many were changed. Counts only. */
export const photoOutcome = (kind: "deposit" | "bill", counts: { valuesRead: number; valuesUnsure: number; valuesChanged: number }, entryId?: string) =>
  acctPost("/smart/photo-outcome", { kind, ...counts, entryId }).catch(() => { /* the score is a nicety: saving never fails over it */ });

export const photoOf = (source: "deposit" | "payment", id: string) => acctGet<{ url: string }>(`/smart/photos/${source}/${encodeURIComponent(id)}`);
