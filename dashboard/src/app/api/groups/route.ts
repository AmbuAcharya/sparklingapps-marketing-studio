import { NextRequest, NextResponse } from "next/server";
import { FacebookGroup, readDb, writeDb } from "@/lib/store";

export async function GET() {
  const db = readDb();
  return NextResponse.json({ groups: db.facebook_groups || [] });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const name = String(body.name || "").trim();
  let url = String(body.url || "").trim();

  if (!name || !url) {
    return NextResponse.json({ error: "Both group name and URL are required." }, { status: 400 });
  }
  if (!/^https?:\/\//i.test(url)) {
    url = `https://www.facebook.com/groups/${url.replace(/^\/+/, "")}`;
  }

  const db = readDb();
  const groups = db.facebook_groups || [];
  const item: FacebookGroup = {
    id: `fb-grp-${Date.now()}`,
    name,
    url
  };
  groups.push(item);
  db.facebook_groups = groups;
  writeDb(db);
  return NextResponse.json({ ok: true, group: item, groups });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing group id." }, { status: 400 });
  }
  const db = readDb();
  db.facebook_groups = (db.facebook_groups || []).filter((g) => g.id !== id);
  writeDb(db);
  return NextResponse.json({ ok: true, groups: db.facebook_groups });
}
