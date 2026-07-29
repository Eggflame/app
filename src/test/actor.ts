export interface ActorUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface ActorSession {
  id: string;
  activeOrganizationId: string | null;
}

export interface ActorPlatform {
  id: string;
  organizationId: string;
}

export interface Actor {
  signedIn: boolean;
  user: ActorUser;
  session: ActorSession;
  platform: ActorPlatform | null;
}

export interface ActorOverrides {
  signedIn?: boolean;
  role?: string;
  user?: Partial<ActorUser>;
  session?: Partial<ActorSession>;
  platform?: ActorPlatform | null;
}

const defaultActor: Actor = {
  signedIn: true,
  user: {
    id: "usr_admin",
    email: "admin@eggflame.com",
    name: "Admin User",
    role: "admin",
  },
  session: { id: "ses_1", activeOrganizationId: "org_platform" },
  platform: { id: "plat_1", organizationId: "org_platform" },
};

let actor: Actor = defaultActor;

export function currentActor(): Actor {
  return actor;
}

export function setActor(overrides: ActorOverrides): Actor {
  actor = {
    signedIn: overrides.signedIn ?? actor.signedIn,
    user: {
      ...actor.user,
      ...overrides.user,
      ...(overrides.role === undefined ? {} : { role: overrides.role }),
    },
    session: { ...actor.session, ...overrides.session },
    platform:
      overrides.platform === undefined ? actor.platform : overrides.platform,
  };
  return actor;
}

export function resetActor(): void {
  actor = defaultActor;
}
