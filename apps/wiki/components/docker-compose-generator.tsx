"use client";

import { Check, Copy, Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { codeToHtml } from "shiki";
import { stringify } from "yaml";

type MediaServer = "none" | "plex" | "jellyfin";

type RivenVersion = "ts" | "v1";

interface TSConfig {
  vfsMountPath: string;
  dbUser: string;
  dbPassword: string;
  dbName: string;
  apiKey: string;
  mediaServer: MediaServer;
  // Plugin settings
  tmdbApiKey: string;
  debridProvider: "realdebrid" | "alldebrid" | "torbox" | "none";
  debridApiKey: string;
  contentSource: "mdblist" | "seerr" | "listrr" | "none";
  contentApiKey: string;
  contentLists: string;
  seerrUrl: string;
  addAnalyticsServices: boolean;
  logsPath: string;
  dataPath: string;
}

// Seerr is reached over the internal Docker network, which doesn't use TLS
// oxlint-disable-next-line sonarjs/no-clear-text-protocols
const DEFAULT_SEERR_URL = "http://seerr:5055";

const CONTENT_SOURCE_LABELS = {
  mdblist: "MDBList",
  seerr: "Seerr",
  listrr: "Listrr",
  none: "None",
} as const satisfies Record<TSConfig["contentSource"], string>;

interface V1Config {
  timezone: string;
  puid: string;
  pgid: string;
  frontendPort: string;
  backendPort: string;
  originUrl: string;
  hostMountPath: string;
  mediaServer: MediaServer;
  backendApiKey: string;
  authSecret: string;
  dbPassword: string;
}

interface DockerService {
  image: string;
  container_name: string;
  command?: string;
  restart?: string;
  shm_size?: string;
  ports?: string[];
  tty?: boolean;
  cap_add?: string[];
  security_opt?: string[];
  devices?: string[];
  environment?: string[] | Record<string, string>;
  env_file?: string;
  depends_on?: Record<string, { condition: string }>;
  volumes?: (
    | string
    | {
        type: string;
        source: string;
        target: string;
        read_only?: boolean;
        bind?: { propagation: string };
      }
  )[];
  healthcheck?: {
    test: string | string[];
    start_period?: string;
    interval: string;
    timeout?: string;
    retries?: number;
  };
}

interface DockerCompose {
  volumes: Record<string, null>;
  services: Record<string, DockerService>;
}

// --- Shared ---

function addMediaServer(
  compose: DockerCompose,
  server: Exclude<MediaServer, "none">,
  mountPath: string,
) {
  if (server === "plex") {
    compose.services["plex"] = {
      image: "plexinc/pms-docker:latest",
      container_name: "plex",
      restart: "unless-stopped",
      ports: ["32400:32400"],
      environment: ["TZ=UTC", "VERSION=docker"],
      volumes: ["plex-config:/config", `${mountPath}:/mount:rslave,z`],
    };
    compose.volumes["plex-config"] = null;
  } else {
    compose.services["jellyfin"] = {
      image: "jellyfin/jellyfin:latest",
      container_name: "jellyfin",
      restart: "unless-stopped",
      ports: ["8096:8096"],
      volumes: [
        "jellyfin-config:/config",
        "jellyfin-cache:/cache",
        `${mountPath}:/mount:rslave,z`,
      ],
    };
    compose.volumes["jellyfin-config"] = null;
    compose.volumes["jellyfin-cache"] = null;
  }
}

function buildSystemdService(mountPath: string) {
  return `[Unit]
Description=Make Riven data bind mount shared
After=local-fs.target
Before=docker.service

[Service]
Type=oneshot
ExecStart=/usr/bin/mount --bind ${mountPath} ${mountPath}
ExecStart=/usr/bin/mount --make-rshared ${mountPath}
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target`;
}

function generateSecret(
  length: number,
  format: "hex" | "base64" = "hex",
): string {
  const bytes = format === "base64" ? length : Math.ceil(length / 2);
  const array = new Uint8Array(bytes);

  crypto.getRandomValues(array);

  if (format === "base64") {
    return btoa(String.fromCodePoint(...array));
  }

  return Array.from(array, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, length);
}

// --- Riven TS Service Builders ---

function getEnabledPlugins(config: TSConfig) {
  // A plugin only runs if it is listed here. `tmdb` and `tvdb` are always on.
  // Torrentio needs no configuration, so it is the default scraper.
  const enabledPlugins = ["torrentio"];

  if (config.debridProvider !== "none" && config.debridApiKey) {
    enabledPlugins.push("stremthru");
  }

  if (config.contentSource !== "none" && config.contentApiKey) {
    enabledPlugins.push(config.contentSource);
  }

  if (config.mediaServer !== "none") {
    enabledPlugins.push(config.mediaServer);
  }

  return enabledPlugins;
}

function formatContentLists(contentLists: string) {
  const lists = contentLists.split(",").map((list) => `"${list.trim()}"`);

  return `[${lists.join(",")}]`;
}

function buildContentSourceEnvLines(config: TSConfig): string[] {
  if (!config.contentApiKey) {
    return [];
  }

  switch (config.contentSource) {
    case "mdblist": {
      return [
        "# MDBList",
        `RIVEN_PLUGIN_SETTING__REPO_PLUGIN_MDBLIST__apiKey="${config.contentApiKey}"`,
        ...(config.contentLists
          ? [
              `RIVEN_PLUGIN_SETTING__REPO_PLUGIN_MDBLIST__lists=${formatContentLists(config.contentLists)}`,
            ]
          : []),
        "",
      ];
    }
    case "seerr": {
      return [
        "# Seerr",
        `RIVEN_PLUGIN_SETTING__REPO_PLUGIN_SEERR__apiKey="${config.contentApiKey}"`,
        ...(config.seerrUrl
          ? [
              `RIVEN_PLUGIN_SETTING__REPO_PLUGIN_SEERR__url="${config.seerrUrl}"`,
            ]
          : []),
        "",
      ];
    }
    case "listrr": {
      return [
        "# Listrr",
        `RIVEN_PLUGIN_SETTING__REPO_PLUGIN_LISTRR__apiKey="${config.contentApiKey}"`,
        ...(config.contentLists
          ? [
              `RIVEN_PLUGIN_SETTING__REPO_PLUGIN_LISTRR__movieLists=${formatContentLists(config.contentLists)}`,
            ]
          : []),
        "",
      ];
    }
    case "none": {
      return [];
    }
  }
}

function buildTSCompose(cfg: TSConfig): {
  compose: string;
  env: string;
  systemd: string;
} {
  const compose = {
    volumes: {
      postgres_data: null,
      redis_data: null,
    },
    services: {
      riven: {
        image: "ghcr.io/rivenmedia/riven-ts:main",
        container_name: "riven",
        restart: "unless-stopped",
        tty: true,
        cap_add: ["SYS_ADMIN"],
        security_opt: ["apparmor:unconfined"],
        devices: ["/dev/fuse"],
        env_file: ".env",
        ports: ["3000:3000"],
        healthcheck: {
          test: "wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/auth/ok || exit 1",
          start_period: "20s",
          timeout: "3s",
          interval: "15s",
          retries: 3,
        },
        volumes: [
          `${cfg.logsPath}:/app/logs`,
          `${cfg.dataPath}:/app/data`,
          `${cfg.vfsMountPath}:/mount:rshared,z`,
        ],
        depends_on: {
          postgres: { condition: "service_healthy" },
          redis: { condition: "service_healthy" },
        },
      },
      postgres: {
        image: "postgres:17-alpine",
        container_name: "riven-db",
        restart: "unless-stopped",
        environment: {
          POSTGRES_USER: cfg.dbUser || "riven",
          POSTGRES_PASSWORD: cfg.dbPassword || "changeme",
          POSTGRES_DB: cfg.dbName || "riven",
        },
        volumes: ["postgres_data:/var/lib/postgresql/data"],
        healthcheck: {
          test: ["CMD-SHELL", `pg_isready -U ${cfg.dbUser || "riven"}`],
          interval: "5s",
          timeout: "5s",
          retries: 5,
        },
      },
      redis: {
        image: "redis:8-alpine",
        container_name: "riven-redis",
        restart: "unless-stopped",
        command: "redis-server --maxmemory-policy noeviction --appendonly yes",
        volumes: ["redis_data:/data"],
        healthcheck: {
          test: ["CMD-SHELL", "redis-cli ping | grep PONG"],
          interval: "5s",
          timeout: "5s",
          retries: 5,
        },
      },
      ...(cfg.addAnalyticsServices && {
        bullboard: {
          container_name: "bullboard",
          image: "venatum/bull-board:latest",
          restart: "unless-stopped",
          ports: ["4000:4000"],
          environment: {
            PORT: "4000",
            REDIS_HOST: "redis",
          },
          depends_on: {
            redis: {
              condition: "service_healthy",
            },
          },
        },
        "redis-insight": {
          container_name: "redis-insight",
          image: "redislabs/redisinsight:latest",
          restart: "unless-stopped",
          environment: {
            RI_REDIS_HOST: "redis",
          },
          ports: ["5540:5540"],
          healthcheck: {
            test: [
              "CMD-SHELL",
              "wget --no-verbose --tries=1 --spider http://localhost:5540/api/health || exit 1",
            ],
            start_period: "20s",
            timeout: "3s",
            interval: "15s",
            retries: 3,
          },
          depends_on: {
            redis: { condition: "service_healthy" },
          },
        },
      }),
    },
  } as const satisfies DockerCompose;

  // Media server
  if (cfg.mediaServer !== "none") {
    addMediaServer(compose, cfg.mediaServer, cfg.vfsMountPath);
  }

  const composeStr = stringify(compose, { lineWidth: 0, nullStr: "" });

  const enabledPlugins = getEnabledPlugins(cfg);

  // .env file
  const envLines: string[] = [
    "# Core Settings",
    `RIVEN_SETTING__databaseUrl="postgres+psycopg2://${cfg.dbUser || "riven"}:${cfg.dbPassword || "changeme"}@${compose.services.postgres.container_name}:5432/${cfg.dbName || "riven"}"`,
    `RIVEN_SETTING__redisUrl="redis://${compose.services.redis.container_name}:6379"`,
    `RIVEN_SETTING__vfsMountPath="/mount"`,
    // Defaults to localhost, which is unreachable from outside the container.
    `RIVEN_SETTING__host="0.0.0.0"`,
    `RIVEN_SETTING__logLevel="info"`,
    `RIVEN_SETTING__enabledLogTransports=["console"]`,
    `RIVEN_SETTING__enabledPlugins=[${enabledPlugins
      .toSorted()
      .map((plugin) => `"${plugin}"`)
      .join(",")}]`,
    "",
  ];

  if (cfg.apiKey) {
    envLines.push(
      "# API key for the frontend, the Seerr webhook and the TUI",
      `RIVEN_SETTING__apiKey="${cfg.apiKey}"`,
      "",
    );
  }

  if (cfg.tmdbApiKey) {
    envLines.push(
      "# TMDB (required)",
      `RIVEN_PLUGIN_SETTING__REPO_PLUGIN_TMDB__apiKey="${cfg.tmdbApiKey}"`,
      "",
    );
  }

  if (cfg.debridProvider !== "none" && cfg.debridApiKey) {
    envLines.push(
      "# Debrid Provider (via StremThru)",
      `RIVEN_PLUGIN_SETTING__REPO_PLUGIN_STREMTHRU__${cfg.debridProvider}ApiKey="${cfg.debridApiKey}"`,
      "",
    );
  }

  envLines.push(...buildContentSourceEnvLines(cfg));

  const envStr = envLines.join("\n");

  const systemd = buildSystemdService(cfg.vfsMountPath);

  return { compose: composeStr, env: envStr, systemd };
}

// --- Legacy V1 Service Builders ---

function buildV1Compose(cfg: V1Config): { compose: string; systemd: string } {
  const compose: DockerCompose = {
    volumes: {
      "riven-frontend-data": null,
      "riven-pg-data": null,
    },
    services: {
      "riven-frontend": {
        image: "spoked/riven-frontend:dev",
        container_name: "riven-frontend",
        restart: "unless-stopped",
        ports: [`${cfg.frontendPort}:3000`],
        environment: [
          `TZ=${cfg.timezone}`,
          "DATABASE_URL=/riven/data/riven.db",
          "BACKEND_URL=http://riven:8080",
          `BACKEND_API_KEY=${cfg.backendApiKey || "CHANGE_ME"}`,
          `AUTH_SECRET=${cfg.authSecret || "CHANGE_ME"}`,
          `ORIGIN=${cfg.originUrl}`,
        ],
        depends_on: {
          riven: { condition: "service_healthy" },
        },
        volumes: ["riven-frontend-data:/riven/data"],
      },
      riven: {
        image: "spoked/riven:dev",
        container_name: "riven",
        restart: "unless-stopped",
        shm_size: "1024m",
        ports: [`${cfg.backendPort}:8080`],
        tty: true,
        cap_add: ["SYS_ADMIN"],
        security_opt: ["apparmor:unconfined"],
        devices: ["/dev/fuse"],
        environment: [
          `PUID=${cfg.puid}`,
          `PGID=${cfg.pgid}`,
          `TZ=${cfg.timezone}`,
          "RIVEN_FORCE_ENV=true",
          `RIVEN_API_KEY=${cfg.backendApiKey || "CHANGE_ME"}`,
          `RIVEN_DATABASE_HOST=postgresql+psycopg2://postgres:${cfg.dbPassword || "CHANGE_ME"}@riven-db:5432/riven`,
          "RIVEN_FILESYSTEM_MOUNT_PATH=/mount",
          `RIVEN_UPDATERS_LIBRARY_PATH=${cfg.hostMountPath}`,
        ],
        healthcheck: {
          test: "curl -s http://localhost:8080 >/dev/null || exit 1",
          interval: "30s",
          timeout: "10s",
          retries: 10,
        },
        volumes: [
          "./data:/riven/data",
          `${cfg.hostMountPath}:/mount:rshared,z`,
        ],
        depends_on: {
          "riven-db": { condition: "service_healthy" },
        },
      },
      "riven-db": {
        image: "postgres:17-alpine",
        container_name: "riven-db",
        environment: {
          PGDATA: "/var/lib/postgresql/data/pgdata",
          POSTGRES_USER: "postgres",
          POSTGRES_PASSWORD: cfg.dbPassword || "CHANGE_ME",
          POSTGRES_DB: "riven",
        },
        volumes: ["riven-pg-data:/var/lib/postgresql/data/pgdata"],
        healthcheck: {
          test: ["CMD-SHELL", "pg_isready -U postgres"],
          interval: "10s",
          timeout: "5s",
          retries: 5,
        },
      },
    },
  };

  if (cfg.mediaServer !== "none") {
    addMediaServer(compose, cfg.mediaServer, cfg.hostMountPath);
  }

  return {
    compose: stringify(compose, { lineWidth: 0, nullStr: "" }),
    systemd: buildSystemdService(cfg.hostMountPath),
  };
}

// --- Components ---

function InputField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  type = "text",
  mono = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  type?: string;
  mono?: boolean;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-medium">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        placeholder={placeholder}
        className={`
          w-full rounded-lg border border-fd-border bg-fd-background px-4 py-2
          text-sm
          focus:ring-2 focus:ring-purple-500/50 focus:outline-none
          ${mono ? `font-mono text-xs` : ""}
        `}
      />
      {hint && <p className="mt-1 text-xs text-fd-muted-foreground">{hint}</p>}
    </div>
  );
}

function CheckboxField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
  onChange: (value: string) => void;
  mono?: boolean;
}) {
  return (
    <div>
      <label className="mb-2 inline-block text-sm font-medium">
        <input
          className="accent-purple-500"
          type="checkbox"
          checked={value === "true"}
          onChange={(event) => {
            onChange(event.target.checked ? "true" : "false");
          }}
        />
        <span className="ml-2">{label}</span>
      </label>
      {hint && <p className="mt-1 text-xs text-fd-muted-foreground">{hint}</p>}
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-medium">{label}</label>
      <select
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="
          w-full rounded-lg border border-fd-border bg-fd-background px-4 py-2
          text-sm
          focus:ring-2 focus:ring-purple-500/50 focus:outline-none
        "
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function CodePreview({
  code,
  language,
  label,
  filename,
}: {
  code: string;
  language: string;
  label: string;
  filename: string;
}) {
  const [highlighted, setHighlighted] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void codeToHtml(code, { lang: language, theme: "github-dark" }).then(
      setHighlighted,
    );
  }, [code, language]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);

    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = filename;

    document.body.append(a);

    a.click();
    a.remove();

    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">{label}</h4>
        <div className="flex gap-2">
          <button
            onClick={() => void handleCopy()}
            className="
              inline-flex items-center gap-1.5 rounded-md border
              border-fd-border bg-fd-background px-3 py-1.5 text-xs font-medium
              transition-colors
              hover:bg-fd-muted/50
            "
            type="button"
          >
            {copied ? (
              <>
                <Check className="size-3.5" /> Copied
              </>
            ) : (
              <>
                <Copy className="size-3.5" /> Copy
              </>
            )}
          </button>
          <button
            onClick={handleDownload}
            className="
              inline-flex items-center gap-1.5 rounded-md bg-purple-600 px-3
              py-1.5 text-xs font-medium text-white transition-colors
              hover:bg-purple-500
            "
            type="button"
          >
            <Download className="size-3.5" /> Download
          </button>
        </div>
      </div>
      <div
        className="
          max-h-[75vh] overflow-auto rounded-lg border border-fd-border text-xs
          [&_pre]:m-0! [&_pre]:bg-transparent! [&_pre]:py-3
        "
        // oxlint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{
          __html: highlighted || "<pre><code>Loading...</code></pre>",
        }}
      />
    </div>
  );
}

function TSConfigForm({
  config,
  update,
}: {
  config: TSConfig;
  update: <K extends keyof TSConfig>(key: K, value: TSConfig[K]) => void;
}) {
  return (
    <div className="space-y-4">
      <InputField
        label="VFS Mount Path"
        value={config.vfsMountPath}
        onChange={(value) => {
          update("vfsMountPath", value);
        }}
        placeholder="/mnt/riven"
        hint="Absolute path on your host for the FUSE mount"
      />

      <InputField
        label="Logs Path"
        value={config.logsPath}
        onChange={(value) => {
          update("logsPath", value);
        }}
        placeholder="./logs"
        hint="Host path for Riven's log files"
      />

      <InputField
        label="Data Path"
        value={config.dataPath}
        onChange={(value) => {
          update("dataPath", value);
        }}
        placeholder="./data"
        hint="Host path for the generated torrent ranking config"
      />

      <div className="grid grid-cols-3 gap-4">
        <InputField
          label="DB User"
          value={config.dbUser}
          onChange={(value) => {
            update("dbUser", value);
          }}
          placeholder="riven"
        />
        <InputField
          label="DB Password"
          value={config.dbPassword}
          onChange={(value) => {
            update("dbPassword", value);
          }}
          placeholder="changeme"
          mono
        />
        <InputField
          label="DB Name"
          value={config.dbName}
          onChange={(value) => {
            update("dbName", value);
          }}
          placeholder="riven"
        />
      </div>

      <button
        onClick={() => {
          update("dbPassword", generateSecret(24));
        }}
        className="
          rounded-md bg-fd-muted px-3 py-1.5 text-xs font-medium
          transition-colors
          hover:bg-fd-muted/80
        "
        type="button"
      >
        Generate DB Password
      </button>

      <InputField
        label="API Key"
        value={config.apiKey}
        onChange={(value) => {
          update("apiKey", value);
        }}
        hint="Callers without a user account, such as the Seerr webhook, send this key"
        mono
      />

      <button
        onClick={() => {
          update("apiKey", generateSecret(64));
        }}
        className="
          rounded-md bg-fd-muted px-3 py-1.5 text-xs font-medium
          transition-colors
          hover:bg-fd-muted/80
        "
        type="button"
      >
        Generate API Key
      </button>

      <SelectField
        label="Media Server"
        value={config.mediaServer}
        onChange={(value) => {
          update("mediaServer", value as MediaServer);
        }}
        options={[
          { value: "none", label: "None (I'll add it later)" },
          { value: "plex", label: "Plex" },
          { value: "jellyfin", label: "Jellyfin" },
        ]}
      />

      <hr className="border-fd-border" />
      <h4 className="font-semibold">Plugin Settings</h4>

      <InputField
        label="TMDB API Key (required)"
        value={config.tmdbApiKey}
        onChange={(value) => {
          update("tmdbApiKey", value);
        }}
        placeholder="Your TMDB API key"
        hint="Get one free at themoviedb.org/settings/api"
        mono
      />

      <div className="grid grid-cols-2 gap-4">
        <SelectField
          label="Debrid Provider"
          value={config.debridProvider}
          onChange={(value) => {
            update("debridProvider", value as TSConfig["debridProvider"]);
          }}
          options={[
            { value: "realdebrid", label: "Real-Debrid" },
            { value: "alldebrid", label: "AllDebrid" },
            { value: "torbox", label: "TorBox" },
            { value: "none", label: "None" },
          ]}
        />
        {config.debridProvider !== "none" && (
          <InputField
            label="Debrid API Key"
            value={config.debridApiKey}
            onChange={(value) => {
              update("debridApiKey", value);
            }}
            placeholder="Your debrid API key"
            mono
          />
        )}
      </div>

      <SelectField
        label="Content Source"
        value={config.contentSource}
        onChange={(value) => {
          update("contentSource", value as TSConfig["contentSource"]);
        }}
        options={Object.entries(CONTENT_SOURCE_LABELS).map(
          ([value, label]) => ({ value, label }),
        )}
      />

      {config.contentSource !== "none" && (
        <>
          <InputField
            label={`${CONTENT_SOURCE_LABELS[config.contentSource]} API Key`}
            value={config.contentApiKey}
            onChange={(value) => {
              update("contentApiKey", value);
            }}
            placeholder="API key"
            mono
          />
          {config.contentSource === "seerr" && (
            <InputField
              label="Seerr URL"
              value={config.seerrUrl}
              onChange={(value) => {
                update("seerrUrl", value);
              }}
              placeholder={DEFAULT_SEERR_URL}
            />
          )}
          {(config.contentSource === "mdblist" ||
            config.contentSource === "listrr") && (
            <InputField
              label="Lists (comma-separated)"
              value={config.contentLists}
              onChange={(value) => {
                update("contentLists", value);
              }}
              placeholder="user/list-name, user/another-list"
              hint={
                config.contentSource === "mdblist"
                  ? 'MDBList list slugs, e.g. "user/my-list"'
                  : "Listrr list IDs"
              }
            />
          )}
        </>
      )}

      <CheckboxField
        label="Add analytics services?"
        hint="Adds analytics services for monitoring Riven's internal queues and cache. Recommended for advanced users. No data is sent to third parties - these are self-hosted services that connect directly to your Riven instance."
        value={config.addAnalyticsServices ? "true" : "false"}
        onChange={(value) => {
          update("addAnalyticsServices", value === "true");
        }}
      />
    </div>
  );
}

function V1ConfigForm({
  config,
  update,
}: {
  config: V1Config;
  update: <K extends keyof V1Config>(key: K, value: V1Config[K]) => void;
}) {
  return (
    <div className="space-y-4">
      <InputField
        label="Timezone"
        value={config.timezone}
        onChange={(value) => {
          update("timezone", value);
        }}
        placeholder="Europe/UTC"
        hint="e.g., America/New_York, Europe/Zurich"
      />

      <div className="grid grid-cols-2 gap-4">
        <InputField
          label="PUID"
          value={config.puid}
          onChange={(value) => {
            update("puid", value);
          }}
          type="number"
        />
        <InputField
          label="PGID"
          value={config.pgid}
          onChange={(value) => {
            update("pgid", value);
          }}
          type="number"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <InputField
          label="Frontend Port"
          value={config.frontendPort}
          onChange={(value) => {
            update("frontendPort", value);
          }}
          type="number"
        />
        <InputField
          label="Backend Port"
          value={config.backendPort}
          onChange={(value) => {
            update("backendPort", value);
          }}
          type="number"
        />
      </div>

      <InputField
        label="Origin URL"
        value={config.originUrl}
        onChange={(value) => {
          update("originUrl", value);
        }}
        placeholder="http://localhost:3000"
        hint="The URL where you'll access the frontend"
      />

      <InputField
        label="Host Mount Path"
        value={config.hostMountPath}
        onChange={(value) => {
          update("hostMountPath", value);
        }}
        placeholder="/mnt/riven"
      />

      <SelectField
        label="Media Server"
        value={config.mediaServer}
        onChange={(value) => {
          update("mediaServer", value as MediaServer);
        }}
        options={[
          { value: "none", label: "None (I'll add it later)" },
          { value: "plex", label: "Plex" },
          { value: "jellyfin", label: "Jellyfin" },
        ]}
      />

      <div
        className="
          space-y-3 rounded-lg border border-fd-border bg-fd-muted/30 p-4
        "
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Secrets</span>
          <button
            onClick={() => {
              update("backendApiKey", generateSecret(32));
              update("authSecret", generateSecret(32, "base64"));
              update("dbPassword", generateSecret(24));
            }}
            className="
              rounded-md bg-purple-600 px-3 py-1.5 text-xs font-medium
              text-white transition-colors
              hover:bg-purple-500
            "
            type="button"
          >
            Generate All
          </button>
        </div>
        <InputField
          label="Backend API Key"
          value={config.backendApiKey}
          onChange={(value) => {
            update("backendApiKey", value);
          }}
          placeholder="Click 'Generate All'"
          mono
        />
        <InputField
          label="Auth Secret"
          value={config.authSecret}
          onChange={(value) => {
            update("authSecret", value);
          }}
          placeholder="Click 'Generate All'"
          mono
        />
        <InputField
          label="Database Password"
          value={config.dbPassword}
          onChange={(value) => {
            update("dbPassword", value);
          }}
          placeholder="Click 'Generate All'"
          mono
        />
      </div>
    </div>
  );
}

function TSPreview({
  output,
  logsPath,
  dataPath,
}: {
  output: { compose: string; env: string; systemd: string };
  logsPath: string;
  dataPath: string;
}) {
  const [tab, setTab] = useState<"systemd" | "compose" | "env">("systemd");

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-fd-border">
        {(
          [
            { id: "systemd", label: "1. riven-mount.service" },
            { id: "compose", label: "2. docker-compose.yml" },
            { id: "env", label: "3. .env" },
          ] as const
        ).map(({ id, label }) => (
          <button
            key={id}
            onClick={() => {
              setTab(id);
            }}
            className={`
              px-4 py-2 text-sm font-medium transition-colors
              ${
                tab === id
                  ? "border-b-2 border-purple-500 text-purple-400"
                  : `
                    text-fd-muted-foreground
                    hover:text-fd-foreground
                  `
              }
            `}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "systemd" && (
        <>
          <div
            className="
              space-y-2 rounded-lg border border-fd-border bg-fd-muted/30 p-4
              text-sm
            "
          >
            <p className="font-medium">Installation:</p>
            <ol
              className="
                list-inside list-decimal space-y-1 text-xs
                text-fd-muted-foreground
              "
            >
              <li>
                Create mount dir:{" "}
                <code className="rounded-sm bg-fd-muted px-1.5 py-0.5">
                  sudo mkdir -p{" "}
                  {/--bind (\S+)/u.exec(output.systemd)?.[1] ?? "/mnt/riven"}
                </code>
              </li>
              <li>
                Save to{" "}
                <code className="rounded-sm bg-fd-muted px-1.5 py-0.5">
                  /etc/systemd/system/riven-mount.service
                </code>
              </li>
              <li>
                Run:{" "}
                <code className="rounded-sm bg-fd-muted px-1.5 py-0.5">
                  sudo systemctl daemon-reload && sudo systemctl enable --now
                  riven-mount.service
                </code>
              </li>
            </ol>
          </div>
          <CodePreview
            code={output.systemd}
            language="ini"
            label="Systemd Service"
            filename="riven-mount.service"
          />
        </>
      )}
      {tab === "compose" && (
        <>
          <div
            className="
              space-y-2 rounded-lg border border-fd-border bg-fd-muted/30 p-4
              text-sm
            "
          >
            <p className="font-medium">Before starting:</p>
            <p className="text-xs text-fd-muted-foreground">
              The container runs as UID/GID 1000, so the bind-mounted
              directories must be owned by it:
            </p>
            <code className="block rounded-sm bg-fd-muted px-1.5 py-0.5 text-xs">
              mkdir -p {logsPath} {dataPath} &amp;&amp; sudo chown -R 1000:1000{" "}
              {logsPath} {dataPath}
            </code>
          </div>
          <CodePreview
            code={output.compose}
            language="yaml"
            label="Docker Compose"
            filename="docker-compose.yml"
          />
        </>
      )}
      {tab === "env" && (
        <CodePreview
          code={output.env}
          language="bash"
          label="Environment File"
          filename=".env"
        />
      )}
    </div>
  );
}

function V1Preview({
  output,
}: {
  output: { compose: string; systemd: string };
}) {
  const [tab, setTab] = useState<"systemd" | "compose">("systemd");

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-fd-border">
        <button
          onClick={() => {
            setTab("systemd");
          }}
          className={`
            px-4 py-2 text-sm font-medium transition-colors
            ${
              tab === "systemd"
                ? "border-b-2 border-fd-primary text-fd-primary"
                : `
                  text-fd-muted-foreground
                  hover:text-fd-foreground
                `
            }
          `}
          type="button"
        >
          1. riven-mount.service
        </button>
        <button
          onClick={() => {
            setTab("compose");
          }}
          className={`
            px-4 py-2 text-sm font-medium transition-colors
            ${
              tab === "compose"
                ? "border-b-2 border-fd-primary text-fd-primary"
                : `
                  text-fd-muted-foreground
                  hover:text-fd-foreground
                `
            }
          `}
          type="button"
        >
          2. docker-compose.yml
        </button>
      </div>

      {tab === "systemd" && (
        <CodePreview
          code={output.systemd}
          language="ini"
          label="Systemd Service"
          filename="riven-mount.service"
        />
      )}
      {tab === "compose" && (
        <CodePreview
          code={output.compose}
          language="yaml"
          label="Docker Compose"
          filename="docker-compose.yml"
        />
      )}
    </div>
  );
}

// --- Main Component ---

export default function DockerComposeGenerator() {
  const [version, setVersion] = useState<RivenVersion>("ts");

  // TS config
  const [tsConfig, setTSConfig] = useState<TSConfig>({
    vfsMountPath: "/mnt/riven",
    logsPath: "./logs",
    dataPath: "./data",
    dbUser: "riven",
    dbPassword: "",
    dbName: "riven",
    apiKey: "",
    mediaServer: "none",
    tmdbApiKey: "",
    debridProvider: "realdebrid",
    debridApiKey: "",
    contentSource: "mdblist",
    contentApiKey: "",
    contentLists: "",
    seerrUrl: DEFAULT_SEERR_URL,
    addAnalyticsServices: false,
  });

  // V1 config
  const [v1Config, setV1Config] = useState<V1Config>({
    timezone: "UTC",
    puid: "1000",
    pgid: "1000",
    frontendPort: "3000",
    backendPort: "8080",
    originUrl: "http://localhost:3000",
    hostMountPath: "/mnt/riven",
    mediaServer: "none",
    backendApiKey: "",
    authSecret: "",
    dbPassword: "",
  });

  const updateTS = <K extends keyof TSConfig>(key: K, value: TSConfig[K]) => {
    setTSConfig((prev) => ({ ...prev, [key]: value }));
  };

  const updateV1 = <K extends keyof V1Config>(key: K, value: V1Config[K]) => {
    setV1Config((prev) => ({ ...prev, [key]: value }));
  };

  const tsOutput = useCallback(() => buildTSCompose(tsConfig), [tsConfig]);
  const v1Output = useCallback(() => buildV1Compose(v1Config), [v1Config]);

  return (
    <div className="space-y-6">
      {/* Version Tabs */}
      <div
        className="
          flex gap-1 rounded-lg border border-fd-border bg-fd-muted/30 p-1
        "
      >
        <button
          onClick={() => {
            setVersion("ts");
          }}
          className={`
            flex-1 rounded-md px-4 py-2.5 text-sm font-medium transition-all
            ${
              version === "ts"
                ? "bg-purple-600 text-white shadow-sm"
                : `
                  text-fd-muted-foreground
                  hover:text-fd-foreground
                `
            }
          `}
          type="button"
        >
          Riven TS (Recommended)
        </button>
        <button
          onClick={() => {
            setVersion("v1");
          }}
          className={`
            flex-1 rounded-md px-4 py-2.5 text-sm font-medium transition-all
            ${
              version === "v1"
                ? "bg-fd-muted text-fd-foreground shadow-sm"
                : `
                  text-fd-muted-foreground
                  hover:text-fd-foreground
                `
            }
          `}
          type="button"
        >
          Legacy v1
        </button>
      </div>

      {version === "v1" && (
        <div
          className="
          rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-4
        "
        >
          <p
            className="
              text-sm font-medium text-yellow-600
              dark:text-yellow-400
            "
          >
            Riven v1 is in maintenance mode and will not receive new features.
            Consider using Riven TS instead.
          </p>
        </div>
      )}

      <div
        className="
          grid gap-8
          lg:grid-cols-2
        "
      >
        {/* Config Form */}
        <div className="space-y-6">
          <h3 className="text-xl font-semibold">Configuration</h3>

          {version === "ts" ? (
            <TSConfigForm config={tsConfig} update={updateTS} />
          ) : (
            <V1ConfigForm config={v1Config} update={updateV1} />
          )}
        </div>

        {/* Preview */}
        <div className="space-y-6">
          <h3 className="text-xl font-semibold">Generated Files</h3>

          {version === "ts" ? (
            <TSPreview
              output={tsOutput()}
              logsPath={tsConfig.logsPath}
              dataPath={tsConfig.dataPath}
            />
          ) : (
            <V1Preview output={v1Output()} />
          )}
        </div>
      </div>
    </div>
  );
}
