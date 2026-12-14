import { Migration } from "@mikro-orm/migrations";

export class Migration20261214190000 extends Migration {
  override up(): void | Promise<void> {
    this.addSql(
      `alter table "media_item" add column "imdb_season_number" int null, add column "imdb_episode_number" int null;`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table "media_item" drop column "imdb_season_number", drop column "imdb_episode_number";`,
    );
  }
}
