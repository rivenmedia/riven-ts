import { gql } from "@apollo/client";

import type {
  SelectStreamMutation,
  SelectStreamMutationVariables,
} from "./select-stream.mutation.typegen";
import type { TypedDocumentNode } from "@apollo/client";

export const SELECT_STREAM: TypedDocumentNode<
  SelectStreamMutation,
  SelectStreamMutationVariables
> = gql`
  mutation SelectStream($id: ID!, $infoHash: String!) {
    selectStream(mediaItemId: $id, infoHash: $infoHash) {
      ... on MediaItem {
        id
        state
      }
    }
  }
`;
