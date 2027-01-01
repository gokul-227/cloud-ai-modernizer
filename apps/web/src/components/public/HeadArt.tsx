import { Art, type ArtScene } from "@/components/Art";

/** Page picture on the right of a public page head; hidden on phones so the words come first. */
export function HeadArt({ scene }: { scene: ArtScene }) {
  return <Art scene={scene} size={240} className="pointer-events-none absolute top-1/2 right-6 hidden -translate-y-1/2 md:block" />;
}
