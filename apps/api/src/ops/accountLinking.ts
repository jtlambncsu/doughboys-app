import {
  AdminLinkProviderForUserCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';

/**
 * Google and Apple sign-in (ADR 0023). Cognito makes a separate user for each new Google or
 * Apple sign-in, with its own `sub`, so a fan who already had a password or passkey account
 * would lose their ratings. The pre sign-up trigger links the two instead, but only when the
 * provider says the email is verified: otherwise anyone could claim someone else's address.
 */
export interface AccountLinker {
  /** The username of the password/passkey account with this verified email, if any. */
  findAccount(userPoolId: string, email: string): Promise<string | undefined>;
  /** Makes `provider` sign-ins with this provider user ID sign in as `username`. */
  link(userPoolId: string, username: string, provider: Provider): Promise<void>;
}

export interface Provider {
  /** Cognito's name for the provider: "Google" or "SignInWithApple". */
  name: string;
  /** The person's ID at the provider. */
  id: string;
}

const PROVIDERS: Record<string, string> = { google: 'Google', signinwithapple: 'SignInWithApple' };

/** Cognito names federated users `<provider>_<id>`: "google_1234", "signinwithapple_001.ab". */
export function providerOf(userName: string): Provider | undefined {
  const at = userName.indexOf('_');
  const name = PROVIDERS[userName.slice(0, at).toLowerCase()];
  const id = userName.slice(at + 1);
  return at > 0 && name && id ? { name, id } : undefined;
}

export class CognitoAccountLinker implements AccountLinker {
  constructor(private readonly client = new CognitoIdentityProviderClient({})) {}

  async findAccount(userPoolId: string, email: string) {
    // The filter is a quoted string; an address with a quote or backslash can't be matched.
    if (/["\\]/.test(email)) return undefined;
    const { Users = [] } = await this.client.send(
      new ListUsersCommand({ UserPoolId: userPoolId, Filter: `email = "${email}"`, Limit: 10 }),
    );
    const account = Users.find(
      (user) =>
        user.UserStatus !== 'EXTERNAL_PROVIDER' &&
        user.Attributes?.some((a) => a.Name === 'email_verified' && a.Value === 'true'),
    );
    return account?.Username;
  }

  async link(userPoolId: string, username: string, provider: Provider) {
    await this.client.send(
      new AdminLinkProviderForUserCommand({
        UserPoolId: userPoolId,
        DestinationUser: { ProviderName: 'Cognito', ProviderAttributeValue: username },
        SourceUser: {
          ProviderName: provider.name,
          ProviderAttributeName: 'Cognito_Subject',
          ProviderAttributeValue: provider.id,
        },
      }),
    );
  }
}
