import { DirectiveLocation, GraphQLDirective, GraphQLString } from "graphql";
import { BigIntResolver, JSONObjectResolver } from "graphql-scalars";
import { buildSchema as baseBuildSchema } from "type-graphql";

import { registerEnums } from "./register-enums.ts";

import type { SetRequired } from "type-fest";
import type { BuildSchemaOptions } from "type-graphql";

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
