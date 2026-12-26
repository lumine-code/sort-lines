const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const { isDeepStrictEqual } = require("node:util");
describe("Sort Lines custom range tracking", () => {
  let editor;
  beforeEach(async () => {
    await lumine.packages.activatePackage("sort-lines");
    editor = await lumine.workspace.open();
  });
  afterEach(() => editor.destroy());

  it("cancels a large whole-buffer sort after the cursor moves using the captured ranges", async (t) => {
    const original = "b\na\n".repeat(2050);
    editor.setText(original);
    editor.setCursorBufferPosition([0, 0]);
    const before = editor.getSelectedBufferRanges();
    const read = t.mock.method(editor, "getSelectedBufferRanges");
    const check = t.mock.method(editor, "hasSelectedBufferRanges");
    const pending = lumine.commands.dispatch(editor.getElement(), "sort-lines:reverse");
    assert.equal(read.mock.callCount(), 1);
    editor.setCursorBufferPosition([1, 0]);
    read.mock.resetCalls();
    await pending;
    assert.ok(check.mock.calls.some((call) => isDeepStrictEqual(call.arguments, [before])));
    assert.equal(read.mock.callCount(), 0);
    assert.equal(editor.getText(), original);
    assert.deepEqual(editor.getCursorBufferPosition().toArray(), [1, 0]);
  });

  it("publishes separate large selections through intermediate text with one undo", async (t) => {
    const original = "b\na\n".repeat(2050) + "middle\n" + "d\nc\n".repeat(2050);
    const expected = "a\nb\n".repeat(2050) + "middle\n" + "c\nd\n".repeat(2050);
    editor.setText(original);
    editor.setSelectedBufferRanges([
      [
        [0, 0],
        [4100, 0],
      ],
      [
        [4101, 0],
        [8201, 0],
      ],
    ]);
    const buffer = editor.getBuffer();
    const seen = [];
    const layer = buffer.addMarkerLayer({
      trackRanges(entries) {
        seen.push([buffer.lineForRow(0), buffer.lineForRow(4101)]);
        return entries.map(({ id }) => ({ id, range: buffer.getRange() }));
      },
    });
    const marker = layer.markRange(buffer.getRange(), { invalidate: "never" });
    const errors = t.mock.method(lumine.notifications, "addError", () => {});
    buffer.clearUndoStack();
    await lumine.commands.dispatch(editor.getElement(), "sort-lines:reverse");
    assert.equal(editor.getText(), expected);
    assert.deepEqual(seen, [
      ["a", "d"],
      ["a", "c"],
    ]);
    assert.deepEqual(marker.getRange(), buffer.getRange());
    assert.equal(errors.mock.callCount(), 0);
    editor.undo();
    assert.equal(editor.getText(), original);
    assert.equal(buffer.undo(), false);
    editor.redo();
    assert.equal(editor.getText(), expected);
  });
});
