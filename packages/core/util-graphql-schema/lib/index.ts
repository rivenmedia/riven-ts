import { BigIntResolver, JSONObjectResolver } from "graphql-scalars";
import { createRequire } from "node:module";
import { buildSchema as baseBuildSchema } from "type-graphql";

import { registerEnums } from "./register-enums.ts";

import type {
  DirectiveLocation as DirectiveLocationType,
  GraphQLDirective as GraphQLDirectiveType,
  GraphQLString as GraphQLStringType,
} from "graphql";
import type { SetRequired } from "type-fest";
import type { BuildSchemaOptions } from "type-graphql";

/**
 * The CommonJS build of `graphql`, which `type-graphql` loads. Vitest resolves a plain
 * `import` of `graphql` to its ESM build, whose `GraphQLDirective` the schema would
 * reject as coming from another realm.
 */
const { DirectiveLocation, GraphQLDirective, GraphQLString } = createRequire(
  import.meta.url,
)("graphql") as {
  DirectiveLocation: typeof DirectiveLocationType;
  GraphQLDirective: typeof GraphQLDirectiveType;
  GraphQLString: typeof GraphQLStringType;
};

export const buildSchema = async (
  options: SetRequired<BuildSchemaOptions, "authChecker">,
) => {
  registerEnums();

  const UnmaskDirective = new GraphQLDirective({
    name: "unmask",
    locations: [DirectiveLocation.FRAGMENT_SPREAD],
    args: {
      mode: {
        type: GraphQLString,
      },
    },
  });

  return baseBuildSchema({
    ...options,
    directives: [...(options.directives ?? []), UnmaskDirective],
    scalarsMap: [
      { type: BigInt, scalar: BigIntResolver },
      { type: Object, scalar: JSONObjectResolver },
    ],
    validate: true,
  });
};
