import { Migration } from "@mikro-orm/migrations";

export class Migration20261228010000 extends Migration {
  override up(): void | Promise<void> {
    this.addSql(
      'alter table "item_request" add column "preferred_resolution" text null;',
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      'alter table "item_request" drop column "preferred_resolution";',
    );
  }
}
