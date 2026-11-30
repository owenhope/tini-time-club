import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
assert.equal(
  new URL(url).hostname,
  "htjnmybbxtmhiyhxiqaz.supabase.co",
  "This test only runs against the development branch."
);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  options
);
const member = createClient(url, process.env.SUPABASE_ANON_KEY, options);
const visitor = createClient(url, process.env.SUPABASE_ANON_KEY, options);
const runId = randomUUID();
const email = `passport-test-${runId}@example.test`;
const password = randomUUID();
let userId;
const locationIds = [];
let reviewId;
const check = (result) => {
  if (result.error) throw new Error(result.error.message);
  return result.data;
};
const rpc = async (name, args) => check(await member.rpc(name, args));
const sharingKeys = new Set(["shares-1", "location-shares-1", "first-invite"]);
const sharing = (passport) =>
  passport.stamps.filter((stamp) => sharingKeys.has(stamp.key));

try {
  userId = check(
    await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })
  ).user.id;
  check(
    await service
      .from("profiles")
      .update({
        username: `stamp_${runId.replaceAll("-", "").slice(0, 16)}`,
        eula_accepted: true,
        is_public: false,
      })
      .eq("id", userId)
  );
  check(await member.auth.signInWithPassword({ email, password }));
  const locations = check(
    await service
      .from("locations")
      .insert(
        Array.from({ length: 10 }, (_, index) => ({
          name: `Passport verification ${runId} ${index}`,
          location: "SRID=4326;POINT(-123.1 49.28)",
          created_by: userId,
        }))
      )
      .select("id")
  );
  locationIds.push(...locations.map(({ id }) => id));
  reviewId = check(
    await service
      .from("reviews")
      .insert({
        user_id: userId,
        location: locationIds[0],
        taste: 4,
        presentation: 4,
        state: 1,
        comment: "Temporary Passport verification",
      })
      .select("id")
      .single()
  ).id;
  let passport = await rpc("get_my_passport_v1");
  assert.equal(sharing(passport).length, 3);
  assert(
    sharing(passport).every((stamp) => !stamp.earned && stamp.progress === 0)
  );
  const baseline = passport.points;
  console.log(
    "PASS: All three first sharing stamps are visible and initially locked."
  );

  const locationShare = (id, channel, outcome) =>
    rpc("log_location_share", {
      p_location_id: id,
      p_channel: channel,
      p_outcome: outcome,
    });
  const reviewShare = (outcome) =>
    rpc("log_review_share", {
      p_review_id: reviewId,
      p_channel: "copy_link",
      p_outcome: outcome,
    });
  const invite = (outcome) =>
    rpc("log_invite_share", {
      p_channel: "sheet",
      p_outcome: outcome,
      p_target_url: "https://tinitimeclub.com",
    });
  for (const outcome of ["failed", "dismissed", "unavailable"]) {
    await locationShare(locationIds[0], "sheet", outcome);
  }
  await reviewShare("previewed");
  await invite("dismissed");
  passport = await rpc("get_my_passport_v1");
  assert(
    sharing(passport).every((stamp) => !stamp.earned && stamp.progress === 0)
  );
  assert.equal(passport.points, baseline);
  console.log(
    "PASS: Failed, dismissed, unavailable, and preview-only actions award nothing."
  );

  await reviewShare("copied");
  await locationShare(
    locationIds[0],
    "instagram_story",
    "opened_with_clipboard"
  );
  await invite("shared");
  const transition = await rpc("reconcile_my_passport_v1");
  assert.deepEqual(
    new Set(transition.unlocked.map((stamp) => stamp.key)),
    sharingKeys
  );
  assert.equal(transition.points - transition.previousPoints, 30);
  passport = await rpc("get_my_passport_v1");
  assert(
    sharing(passport).every((stamp) => stamp.earned && stamp.progress === 1)
  );
  assert.equal(passport.points, baseline + 30);
  console.log(
    "PASS: Review share, location handoff, and shared invitation unlock three stamps (+30 points)."
  );

  await reviewShare("opened");
  await locationShare(locationIds[0], "copy_link", "copied");
  await invite("shared");
  const repeat = await rpc("reconcile_my_passport_v1");
  assert.equal(repeat.unlocked.length, 0);
  assert.equal(repeat.points, baseline + 30);
  console.log(
    "PASS: Repeated shares and invitations do not duplicate awards or points."
  );

  for (const id of locationIds.slice(1))
    await locationShare(id, "message", "opened");
  const milestone = await rpc("reconcile_my_passport_v1");
  assert.deepEqual(
    milestone.unlocked.map((stamp) => stamp.key),
    ["location-shares-10"]
  );
  assert.equal(milestone.points, baseline + 55);
  console.log(
    "PASS: Ten distinct locations unlock the next milestone (+25 points)."
  );

  assert(
    (
      await visitor.rpc("log_location_share", {
        p_location_id: locationIds[0],
        p_channel: "copy_link",
        p_outcome: "copied",
      })
    ).error
  );
  assert((await member.from("location_share_events").select("id")).error);
  assert(
    (
      await member.rpc("log_location_share", {
        p_location_id: -1,
        p_channel: "message",
        p_outcome: "opened",
      })
    ).error
  );
  console.log(
    "PASS: Visitor access, direct event reads, and invalid locations are rejected."
  );
} finally {
  // Delete only this run's fixtures; removing the account cascades awards/events.
  if (reviewId)
    check(await service.from("reviews").delete().eq("id", reviewId));
  if (locationIds.length)
    check(await service.from("locations").delete().in("id", locationIds));
  if (userId) check(await service.auth.admin.deleteUser(userId));
  console.log("Temporary verification fixtures removed.");
}
