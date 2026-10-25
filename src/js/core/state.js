// Estado global del frontend (`appState`, `globals`, jugadores conectados) y tablas fijas
// como los grupos de `server.properties`.

export const statusLabels = {
  offline: "Apagado",
  starting: "Iniciando",
  running: "Encendido",
  waiting_eula: "Esperando EULA",
};

export const appState = {
  status: "offline",
  activeSession: null,
  javaVersions: [],
  eulaPending: false,
  currentPage: "home",
  pendingCreateFlow: false,
  savedServers: [],
  localZipModpackPath: null,
  modpackGallery: [],
  galleryIndex: -1,
};

export const connectedPlayers = new Set();

export const globals = {
  statsInterval: null,
  pendingConfirmAction: null,
  lastRenderedSessionDir: null,
  parsedProperties: {},
  rawPropertiesLines: [],
  cachedVanillaVersions: null,
};

export const EXCLUDED_PROPERTIES = [];

// Las claves son ids; el título visible sale de `props.group_<id>` en los locales.
export const PROPERTY_GROUPS = {
  world: ["motd", "max-players", "max-world-size", "view-distance", "simulation-distance", "max-build-height", "allow-nether", "generate-structures"],
  rules: ["gamemode", "difficulty", "hardcore", "pvp", "allow-flight", "force-gamemode"],
  entities: ["spawn-monsters", "spawn-animals", "spawn-npcs"],
  security: ["enforce-whitelist", "white-list", "online-mode", "function-permission-level", "op-permission-level", "hide-online-players", "prevent-proxy-connections"],
  network: ["server-ip", "server-port", "network-compression-threshold", "entity-broadcast-range-percentage", "enable-command-block", "enable-rcon", "enable-query", "rate-limit", "player-idle-timeout", "sync-chunk-writes", "enable-status"],
  world_advanced: ["level-name", "level-seed", "level-type", "generator-settings"],
  resource_packs: ["require-resource-pack", "resource-pack", "resource-pack-id", "resource-pack-prompt", "resource-pack-sha1", "initial-enabled-packs", "initial-disabled-packs"],
  management: ["management-server-enabled", "management-server-host", "management-server-port", "management-server-secret", "management-server-allowed-origins", "management-server-tls-enabled", "management-server-tls-keystore", "management-server-tls-keystore-password"]
};
