import { UserModel } from '../models/user.model';

export const UserService = {
  async getSafeUser(id: string) {
    const user = await UserModel.findById(id);
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatarUrl,
      provider: user.passwordHash ? 'local' : 'google',
      role: user.role,
      createdAt: user.createdAt,
    };
  },
};