import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { generateDocumentId, validateDocumentId } from "../src/utils/documentId.ts";
import { readZipEntry, validatePreviewArchive } from "../src/lib/uploads/preview.ts";
import {
  getUndergradClearanceState,
  isParticipantKey,
  setUndergradAllParticipantsState,
  updateUndergradParticipantState,
} from "../src/utils/undergradClearance.ts";

test("tracking accepts legacy IDs and issues fixed-length randomized IDs", () => {
  assert.equal(validateDocumentId("SPUP_Clearance_2025_ABC123"), true);
  assert.equal(validateDocumentId("SPUP_Clearance_2025_ABC123/path"), false);
  assert.equal(validateDocumentId("SPUP_Clearance_2025_ABC123\n"), false);
  const ids = Array.from({ length: 128 }, generateDocumentId);
  assert.equal(new Set(ids).size, 128);
  for (const id of ids) {
    assert.match(id, /^SPUP_Clearance_\d{4}_[A-Z0-9]{20}$/);
    assert.equal(validateDocumentId(id), true);
  }
});

test("undergraduate clearance derives from all participants and preserves legacy records", () => {
  const submission = {
    level: "undergrad",
    status: "Submitted",
    name: "Synthetic leader",
    studentId: "TEST-1",
    groupMembers: [{ name: "Synthetic member", studentID: "TEST-2" }],
  };
  assert.equal(getUndergradClearanceState(submission).status, "Submitted");
  const oneCleared = updateUndergradParticipantState(submission, "member:0", true);
  assert.equal(oneCleared.clearedCount, 1);
  assert.equal(oneCleared.status, "Submitted");
  assert.equal(updateUndergradParticipantState({ ...submission, ...oneCleared }, "leader", true).status, "Cleared");
  assert.equal(setUndergradAllParticipantsState(submission, true).status, "Cleared");
  assert.equal(getUndergradClearanceState({ ...submission, status: "Cleared" }).clearedCount, 2);
});

test("participant keys require canonical in-range indices", () => {
  for (const invalid of [null, false, "admin:0", "member:-1", "member:01", "member:1x", "member:1000000000"]) {
    assert.equal(isParticipantKey(invalid), false);
  }
  assert.equal(isParticipantKey("leader"), true);
  assert.equal(isParticipantKey("member:1"), true);
  assert.throws(() => updateUndergradParticipantState({
    level: "undergrad", status: "Submitted", groupMembers: [], name: "", studentId: "",
  }, "member:1", true), /Invalid undergrad participant key/);
});

test("archive previews validate the central directory and limit decoded data", async () => {
  const zip = new JSZip();
  zip.file("synthetic.txt", "a".repeat(90_000));
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  assert.doesNotThrow(() => validatePreviewArchive(bytes));

  const corrupted = bytes.slice();
  new DataView(corrupted.buffer).setUint16(corrupted.length - 12, 0, true);
  assert.throws(() => validatePreviewArchive(corrupted), /cannot be opened/);
  assert.throws(() => validatePreviewArchive(bytes.subarray(0, 20)), /cannot be opened/);

  const loaded = await JSZip.loadAsync(bytes);
  const entry = loaded.file("synthetic.txt");
  await assert.rejects(readZipEntry(entry, 1024), /exceeds the portal/);
  assert.equal((await readZipEntry(entry, 90_000)).byteLength, 90_000);
});
