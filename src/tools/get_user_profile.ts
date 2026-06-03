import profile from '../../data/profile.json';

export function get_user_profile(_args: Record<string, unknown>): unknown {
  return profile;
}