// prisma/seed.ts
// Creates 1 viral post + 10,000 users so k6 can immediately start hammering

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // Create the one viral post everyone will comment on
  const post = await prisma.post.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      title: 'Breaking: Something huge just happened',
      content: 'Everyone is talking about this. What do you think?',
    },
  });
  console.log(`Created post: "${post.title}" (id=${post.id})`);

  // Batch-insert 10,000 users in chunks of 500
  const TOTAL_USERS = 10_000;
  const CHUNK = 500;
  let created = 0;

  for (let i = 0; i < TOTAL_USERS; i += CHUNK) {
    const users = Array.from({ length: Math.min(CHUNK, TOTAL_USERS - i) }, (_, j) => ({
      username: `user_${i + j + 1}`,
      email: `user_${i + j + 1}@example.com`,
    }));

    await prisma.user.createMany({ data: users, skipDuplicates: true });
    created += users.length;
    process.stdout.write(`\rCreated ${created}/${TOTAL_USERS} users...`);
  }

  console.log(`\nDone! ${TOTAL_USERS} users ready.`);
  console.log('Run k6: k6 run k6/load-test.js');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
