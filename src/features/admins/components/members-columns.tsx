export interface Member {
  id: string;
  role: string;
  createdAt: Date | string;
  user: {
    id: string;
    name: string | null;
    email: string;
    role: string | null;
    accounts: { id: string }[];
  };
}
