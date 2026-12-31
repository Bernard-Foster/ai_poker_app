This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Firebase Hosting previews

The Firebase SDK is restricted to version 12 because the Firebase Hosting framework adapter's `firebase-frameworks` dependency currently supports Firebase through version 12. Check its peer dependencies before upgrading the SDK; Cloud Build installs the adapter separately from the GitHub Actions runner.

Tournament games run on the server. Production checkpoints use the default Firestore database and expire seven days after the last game action when Firestore TTL is enabled on `tournamentCheckpoints.expiresAt`. Firestore reads, writes, storage, and TTL deletes may incur charges. Local development uses in-memory games unless `FIRESTORE_EMULATOR_HOST` is set.

Checkpoints include private cards and must remain server-only; the existing default-deny Firestore rule applies. Checkpoint version 1 depends on the pinned `poker-ts` version and the engine's object layout. Changes to either require a compatible checkpoint migration or a version change; do not silently restore an incompatible checkpoint.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

<!-- Preview deployment test -->
