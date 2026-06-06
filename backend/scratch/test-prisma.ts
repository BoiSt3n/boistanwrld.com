import { PrismaClient } from "@prisma/client";
import "dotenv/config";

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({ take: 1 });
  console.log("Prisma Client connection successful!", users);
}

main()
  .catch((err) => {
    console.error("Prisma Client connection failed:", err);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
