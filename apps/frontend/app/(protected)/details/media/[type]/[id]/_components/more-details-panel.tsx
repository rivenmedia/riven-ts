import { SectionHeading } from "#components/media/section-heading/section-heading.tsx";
import { formatCurrency } from "#lib/utils/format-currency.ts";

import type {
  SpokenLanguage,
  ProductionCompany,
} from "#app/_types/__generated__/graphql.ts";

interface MoreDetailsPanelProps {
  budget?: number | null;
  revenue?: number | null;
  originCountry: string[];
  spokenLanguages: SpokenLanguage[] | null;
  productionCompanies: ProductionCompany[] | null;
  homepage?: string | null;
  imdbId?: string | null;
  externalLinks: { key: string; label: string; url: string }[];
}

export function MoreDetailsPanel({
  budget,
  revenue,
  originCountry,
  spokenLanguages,
  productionCompanies,
  homepage,
  imdbId,
  externalLinks,
}: MoreDetailsPanelProps) {
  const duplicateCompanyNames = new Set(
    productionCompanies
      ?.filter(
        (company, index, self) =>
          index !== self.findIndex(({ name }) => name === company.name),
      )
      .map(({ name }) => name.toLowerCase()),
  );

  return (
    <div className="min-w-0 flex-1">
      <SectionHeading title="More Details" />
      <div className="flex flex-col gap-6 text-sm">
        {(Boolean(budget) || Boolean(revenue)) && (
          <div className="flex flex-wrap gap-12">
            {budget ? (
              <div className="flex min-w-30 flex-col gap-1">
                <span
                  className="
                    text-xs font-semibold tracking-wider text-muted-foreground
                    uppercase
                  "
                >
                  Budget
                </span>
                <span className="font-mono text-foreground">
                  {formatCurrency(budget, "USD")}
                </span>
              </div>
            ) : null}
            {revenue ? (
              <div className="flex min-w-30 flex-col gap-1">
                <span
                  className="
                    text-xs font-semibold tracking-wider text-muted-foreground
                    uppercase
                  "
                >
                  Revenue
                </span>
                <span className="font-mono text-foreground">
                  {formatCurrency(revenue, "USD")}
                </span>
              </div>
            ) : null}
          </div>
        )}
        {(originCountry.length > 0 ||
          (spokenLanguages && spokenLanguages.length > 0)) && (
          <div className="flex flex-wrap gap-12">
            {originCountry.length > 0 && (
              <div className="flex min-w-30 flex-col gap-1">
                <span
                  className="
                    text-xs font-semibold tracking-wider text-muted-foreground
                    uppercase
                  "
                >
                  Origin
                </span>
                <span className="text-foreground">
                  {originCountry.join(", ")}
                </span>
              </div>
            )}
            {spokenLanguages && spokenLanguages.length > 0 && (
              <div className="flex min-w-30 flex-col gap-1">
                <span
                  className="
                    text-xs font-semibold tracking-wider text-muted-foreground
                    uppercase
                  "
                >
                  Languages
                </span>
                <span className="text-foreground">
                  {spokenLanguages
                    .map(({ englishName }) => englishName)
                    .join(", ")}
                </span>
              </div>
            )}
          </div>
        )}
        {productionCompanies && productionCompanies.length > 0 && (
          <div className="flex flex-col gap-2">
            <span
              className="
                text-xs font-semibold tracking-wider text-muted-foreground
                uppercase
              "
            >
              Production
            </span>
            <div className="flex flex-wrap gap-2">
              {productionCompanies.map((company) => {
                const isDuplicated = duplicateCompanyNames.has(
                  company.name.toLowerCase(),
                );

                return (
                  <span
                    key={company.id}
                    className="
                      rounded-xs border border-white/10 bg-white/5 px-2 py-1
                      text-xs text-muted-foreground
                    "
                  >
                    {company.name}{" "}
                    {isDuplicated && `[${company.originCountry}]`}
                  </span>
                );
              })}
            </div>
          </div>
        )}
        {(homepage ?? imdbId ?? externalLinks.length > 0) && (
          <div className="flex flex-col gap-2">
            <span
              className="
                text-xs font-semibold tracking-wider text-muted-foreground
                uppercase
              "
            >
              Links
            </span>
            <div className="flex flex-wrap gap-2">
              {homepage && (
                <a
                  href={homepage}
                  target="_blank"
                  rel="external noopener noreferrer"
                  className="
                    rounded-md border border-white/10 bg-white/5 px-3 py-1.5
                    text-xs font-medium text-foreground transition-colors
                    hover:bg-white/10
                  "
                >
                  Website
                </a>
              )}
              {imdbId && (
                <a
                  href={`https://www.imdb.com/title/${imdbId}/parentalguide/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="
                    rounded-md border border-white/10 bg-white/5 px-3 py-1.5
                    text-xs font-medium text-foreground transition-colors
                    hover:bg-white/10
                  "
                >
                  Parental Guide
                </a>
              )}
              {externalLinks.map((link) => (
                <a
                  key={link.key}
                  href={link.url}
                  target="_blank"
                  rel="external noopener noreferrer"
                  className="
                    rounded-md border border-white/10 bg-white/5 px-3 py-1.5
                    text-xs font-medium text-foreground transition-colors
                    hover:bg-white/10
                  "
                >
                  {link.label}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
