import z from "zod";

export const PeerflixSettings = z
  .object({
    manifestUrl: z
      .url()
      .meta({ secret: true })
      .describe(
        "Full Peerflix manifest URL, including the enc_... path (or the addon base URL).",
      ),
  })
  .meta({ title: "Peerflix" });

export type PeerflixSettings = z.infer<typeof PeerflixSettings>;
