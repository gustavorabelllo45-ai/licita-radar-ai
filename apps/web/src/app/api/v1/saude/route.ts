import { infra } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function GET() {
  const testar = (p: Promise<unknown>) => p.then(() => true, () => false);
  const [banco, redis] = await Promise.all([testar(infra().pool.query("select 1")), testar(infra().redis.ping())]);
  return Response.json({ ok: banco && redis, banco, redis }, { status: banco && redis ? 200 : 503 });
}
