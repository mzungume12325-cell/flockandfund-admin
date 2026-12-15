import { acctGet, acctPost } from "../api";
import type { PersonMatch, ReadResult } from "./smartForm";
import type { ReadyPhoto } from "./photo";

// The Api's /accounting/smart routes (SmartPhoto.ts). Reading a photo writes nothing.

export const smartStatus = () => acctGet<{ photoEntry: boolean }>("/smart");

const image = (p: ReadyPhoto) => ({ mediaType: p.mediaType, data: p.data, width: p.width, height: p.height });

export const readPhoto = (kind: "deposit" | "bill", photo: ReadyPhoto) =>
  acctPost<ReadResult>("/smart/read-photo", { kind, image: image(photo), fileName: photo.name });

export const matchPeople = (names: string[]) => acctPost<{ matches: PersonMatch[] }>("/smart/match-people", { names });

/** Keep the photo with the deposit or payment just saved. */
export const keepPhoto = (source: "deposit" | "payment", id: string, photo: ReadyPhoto) =>
  acctPost<{ kept: boolean }>("/smart/photos", { source, id, image: image(photo) });

export const photoOf = (source: "deposit" | "payment", id: string) => acctGet<{ url: string }>(`/smart/photos/${source}/${encodeURIComponent(id)}`);
