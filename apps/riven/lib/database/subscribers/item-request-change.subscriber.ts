import {
  Episode,
  ItemRequest,
  Movie,
} from "@repo/util-plugin-sdk/dto/entities";

import { getExternalIdTopics, pubSub } from "#graphql/pubsub.ts";

import type {
  EntityManager,
  EntityName,
  EventArgs,
  EventSubscriber,
  FlushEventArgs,
  TransactionEventArgs,
} from "@mikro-orm/core";

/**
 * Publishes an `ITEM_REQUEST_CHANGED` event for each item request that is created, updated or removed,
 * once the transaction persisting it has committed, so subscribers never see uncommitted data.
 *
 * Changes are collected per entity manager as they are persisted, as an explicit transaction's change sets
 * are cleared when its flush completes, before the transaction commits.
 * Changes made in a nested transaction are published when its savepoint is released.
 */
export class ItemRequestChangeSubscriber implements EventSubscriber<ItemRequest> {
  readonly #pendingChanges = new WeakMap<EntityManager, Set<ItemRequest>>();

  public getSubscribedEntities(): EntityName<ItemRequest>[] {
    return [ItemRequest];
  }

  public async onFlush({ em, uow }: FlushEventArgs) {
    // A new episode stream can change the fallback list while the request stays ongoing.
    for (const { entity, payload } of uow.getChangeSets()) {
      if (
        (entity instanceof Episode || entity instanceof Movie) &&
        "activeStream" in payload
      ) {
        const request = await entity.itemRequest.loadOrFail();

        if (request.preferredResolution) {
          this.#trackChange(em, request);
        }
      }
    }
  }

  public afterCreate(args: EventArgs<ItemRequest>) {
    this.#trackChange(args.em, args.entity);
  }

  public afterUpdate(args: EventArgs<ItemRequest>) {
    this.#trackChange(args.em, args.entity);
  }

  public afterDelete(args: EventArgs<ItemRequest>) {
    this.#trackChange(args.em, args.entity);
  }

  public afterTransactionCommit({ em }: TransactionEventArgs) {
    const changes = this.#pendingChanges.get(em);

    if (!changes) {
      return;
    }

    this.#pendingChanges.delete(em);

    for (const itemRequest of changes) {
      for (const topic of getExternalIdTopics(itemRequest)) {
        pubSub.publish("ITEM_REQUEST_CHANGED", topic, itemRequest.id);
      }
    }
  }

  public afterTransactionRollback({ em }: TransactionEventArgs) {
    this.#pendingChanges.delete(em);
  }

  #trackChange(em: EntityManager, entity: ItemRequest) {
    const changes = this.#pendingChanges.get(em) ?? new Set<ItemRequest>();

    changes.add(entity);

    this.#pendingChanges.set(em, changes);
  }
}
