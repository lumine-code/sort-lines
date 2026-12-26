const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("sort-lines", () => {
  let editor;

  beforeEach(async () => {
    globalThis.attachToDOM(lumine.workspace.getElement());
    editor = await lumine.workspace.open();
    const activation = lumine.packages.activatePackage("sort-lines");
    lumine.commands.dispatch(lumine.views.getView(editor), "sort-lines:sort");
    await activation;
  });

  function dispatch(commandName, targetEditor = editor) {
    lumine.commands.dispatch(lumine.views.getView(targetEditor), `sort-lines:${commandName}`);
  }

  function transform(commandName, text) {
    editor.setText(text);
    editor.setCursorBufferPosition([0, 0]);
    dispatch(commandName);
    return editor.getText();
  }

  it("requires an editable document target instead of forwarding from another surface", () => {
    const workspace = lumine.workspace.getElement();
    editor.setText("b\na");
    lumine.commands.dispatch(workspace, "sort-lines:sort");
    assert.equal(editor.getText(), "b\na");
    assert.equal(lumine.commands.canDispatch(workspace, "sort-lines:sort"), false);
    const mini = lumine.workspace.buildTextEditor({ mini: true });
    workspace.appendChild(mini.getElement());
    assert.equal(lumine.commands.canDispatch(mini.getElement(), "sort-lines:sort"), false);
    mini.destroy();
    editor.setReadOnly(true);
    assert.equal(lumine.commands.canDispatch(editor.getElement(), "sort-lines:sort"), false);
  });

  describe("target ranges", () => {
    it("processes the entire buffer when no text is selected", () => {
      assert.equal(
        transform("sort", "Hydrogen \nHelium   \nLithium    "),
        "Helium   \nHydrogen \nLithium    ",
      );
    });

    it("sorts a small buffer with multiple empty cursors without taking a range snapshot", (t) => {
      editor.setText("b\na");
      editor.setCursorBufferPosition([0, 0]);
      editor.addCursorAtBufferPosition([1, 0]);
      const read = t.mock.method(editor, "getSelectedBufferRanges");
      dispatch("sort");
      assert.equal(editor.getText(), "a\nb");
      assert.equal(read.mock.callCount(), 0);
    });

    it("preserves a trailing newline", () => {
      assert.equal(
        transform("sort", "Hydrogen \nHelium   \nLithium  \n"),
        "Helium   \nHydrogen \nLithium  \n",
      );
    });

    it("leaves an empty buffer unchanged", () => {
      assert.equal(transform("sort", ""), "");
    });

    it("expands a whole-line selection without including the next line", () => {
      editor.setText("Hydrogen\nHelium\nLithium\nBeryllium\nBoron\n");
      editor.setSelectedBufferRange([
        [1, 0],
        [4, 0],
      ]);

      dispatch("sort");

      assert.equal(editor.getText(), "Hydrogen\nBeryllium\nHelium\nLithium\nBoron\n");
    });

    it("expands a partial selection to complete lines", () => {
      editor.setText("Hydrogen\nHelium\nLithium\nBeryllium\nBoron\n");
      editor.setSelectedBufferRange([
        [1, 3],
        [3, 2],
      ]);

      dispatch("sort");

      assert.equal(editor.getText(), "Hydrogen\nBeryllium\nHelium\nLithium\nBoron\n");
    });

    it("skips a partial selection on a single long line without reading it or adding history", (t) => {
      editor.setText("x".repeat(65536) + "\nend");
      editor.setSelectedBufferRange([
        [0, 10],
        [0, 20],
      ]);
      const buffer = editor.getBuffer();
      const revision = buffer.getTextRevision();
      const selection = editor.getSelectedBufferRange();
      buffer.clearUndoStack();
      const read = t.mock.method(buffer, "getTextInRange");
      const snapshot = t.mock.method(buffer, "getTextSnapshotInRange");
      dispatch("sort");
      assert.equal(read.mock.callCount(), 0);
      assert.equal(snapshot.mock.callCount(), 0);
      assert.equal(buffer.getTextRevision(), revision);
      assert.deepEqual(editor.getSelectedBufferRange(), selection);
      assert.equal(buffer.undo(), false);
    });

    it("processes multiple selections independently", () => {
      editor.setText("Hydrogen\nHelium\nBeryllium\nCarbon\nFluorine\nAluminum\nGallium\n");
      editor.setSelectedBufferRange([
        [1, 0],
        [3, 0],
      ]);
      editor.addSelectionForBufferRange([
        [4, 0],
        [6, 0],
      ]);

      dispatch("sort");

      assert.equal(
        editor.getText(),
        "Hydrogen\nBeryllium\nHelium\nCarbon\nAluminum\nFluorine\nGallium\n",
      );
    });

    it("processes shrinking selections from bottom to top", () => {
      editor.setText("a\na\nmiddle\nb\nb\nend");
      editor.setSelectedBufferRange([
        [0, 0],
        [2, 0],
      ]);
      editor.addSelectionForBufferRange([
        [3, 0],
        [5, 0],
      ]);

      dispatch("unique");

      assert.equal(editor.getText(), "a\nmiddle\nb\nend");
    });

    it("reverses overlapping expanded line ranges once without splitting their text", () => {
      editor.setText("aa\nbb\nlongtail");
      editor.setSelectedBufferRanges([
        [
          [0, 0],
          [1, 1],
        ],
        [
          [1, 2],
          [2, 4],
        ],
      ]);
      assert.equal(editor.getSelections().length, 2);

      dispatch("reverse");

      assert.equal(editor.getText(), "longtail\nbb\naa");
    });

    it("deduplicates each line in an overlapping selection only once", () => {
      editor.setText("a\nbb\nbb\nbb\nz");
      editor.setSelectedBufferRanges([
        [
          [0, 0],
          [1, 1],
        ],
        [
          [1, 2],
          [3, 1],
        ],
      ]);

      dispatch("unique");

      assert.equal(editor.getText(), "a\nbb\nz");
    });

    it("keeps adjacent line blocks independent", () => {
      editor.setText("b\naa\nd\ncc\nend");
      editor.setSelectedBufferRanges([
        [
          [0, 1],
          [1, 1],
        ],
        [
          [2, 1],
          [3, 1],
        ],
      ]);

      dispatch("sort");

      assert.equal(editor.getText(), "aa\nb\ncc\nd\nend");
    });

    it("preserves the final newline and CRLF while merging overlapping ranges", () => {
      editor.setText("aa\r\nbb\r\nlongtail\r\n");
      editor.setSelectedBufferRanges([
        [
          [0, 0],
          [1, 1],
        ],
        [
          [1, 2],
          [3, 0],
        ],
      ]);

      dispatch("reverse");

      assert.equal(editor.getText(), "longtail\r\nbb\r\naa\r\n");
    });

    it("restores text and disjoint selections with one undo after merging line ranges", () => {
      const original = "aa\nbb\nlongtail\nend";
      editor.setText(original);
      editor.setSelectedBufferRanges([
        [
          [0, 0],
          [1, 1],
        ],
        [
          [1, 2],
          [2, 4],
        ],
      ]);
      const selections = editor.getSelectedBufferRanges();

      dispatch("reverse");
      editor.undo();

      assert.equal(editor.getText(), original);
      assert.deepEqual(editor.getSelectedBufferRanges(), selections);
    });

    it("groups changes to multiple selections into one undo step", () => {
      const originalText = "a\na\nmiddle\nb\nb\nend";
      editor.setText(originalText);
      editor.setSelectedBufferRange([
        [0, 0],
        [2, 0],
      ]);
      editor.addSelectionForBufferRange([
        [3, 0],
        [5, 0],
      ]);

      dispatch("unique");
      editor.undo();

      assert.equal(editor.getText(), originalText);
    });

    it("uses the editor receiving the command instead of the active editor", async () => {
      const otherEditor = await lumine.workspace.open();
      editor.setText("c\na\nb");
      otherEditor.setText("z\ny\nx");

      dispatch("sort", editor);

      assert.equal(editor.getText(), "a\nb\nc");
      assert.equal(otherEditor.getText(), "z\ny\nx");
    });
  });

  describe("alphabetic ordering", () => {
    it("sorts case-sensitively", () => {
      assert.equal(transform("sort", "helium\nHelium\nhelium"), "helium\nhelium\nHelium");
    });

    it("sorts case-insensitively while retaining the order of equal values", () => {
      assert.equal(transform("case-insensitive-sort", "B\na\nA\nb"), "a\nA\nB\nb");
    });

    it("sorts in descending order", () => {
      assert.equal(
        transform("reverse-sort", "Hydrogen\nHelium\nLithium"),
        "Lithium\nHydrogen\nHelium",
      );
    });

    it("uses a deterministic locale", () => {
      assert.equal(
        transform("sort", "uber\nvice_gr\nvice_serbia\nvice_spain\nvice\nvicechina"),
        "uber\nvice\nvice_gr\nvice_serbia\nvice_spain\nvicechina",
      );
    });
  });

  describe("natural ordering", () => {
    const examples = [
      {
        name: "leading numbers",
        input: ["4a", "1a", "2a", "12a", "3a", "0a"],
        expected: ["0a", "1a", "2a", "3a", "4a", "12a"],
      },
      {
        name: "trailing numbers",
        input: ["a4", "a0", "a12", "a1", "a2", "a3"],
        expected: ["a0", "a1", "a2", "a3", "a4", "a12"],
      },
      {
        name: "leading zeroes",
        input: ["a01", "a001", "a003", "a002", "a02"],
        expected: ["a001", "a01", "a002", "a02", "a003"],
      },
      {
        name: "floating-point numbers",
        input: ["10.0401", "10.022", "10.042", "10.021999"],
        expected: ["10.021999", "10.022", "10.0401", "10.042"],
      },
      {
        name: "scientific notation",
        input: ["1.528535048e5", "1.528535047e7", "1.528535049e3"],
        expected: ["1.528535049e3", "1.528535048e5", "1.528535047e7"],
      },
      {
        name: "IP addresses",
        input: ["192.168.0.100", "192.168.0.1", "192.168.1.1"],
        expected: ["192.168.0.1", "192.168.0.100", "192.168.1.1"],
      },
      {
        name: "filenames",
        input: ["car.mov", "01alpha.sgi", "001alpha.sgi", "my.string_41299.tif"],
        expected: ["001alpha.sgi", "01alpha.sgi", "car.mov", "my.string_41299.tif"],
      },
      {
        name: "dates",
        input: ["10/12/2008", "10/11/2008", "10/11/2007", "10/12/2007"],
        expected: ["10/11/2007", "10/12/2007", "10/11/2008", "10/12/2008"],
      },
      {
        name: "money",
        input: ["$10002.00", "$10001.02", "$10001.01"],
        expected: ["$10001.01", "$10001.02", "$10002.00"],
      },
    ];

    for (const { name, input, expected } of examples) {
      it(`sorts ${name}`, () => {
        assert.equal(transform("natural", input.join("\n")), expected.join("\n"));
      });
    }
  });

  describe("other transformations", () => {
    it("sorts by length", () => {
      assert.equal(
        transform("by-length", "Hydrogen\nHelium\nLithium\nBeryllium\nBoron"),
        "Boron\nHelium\nLithium\nHydrogen\nBeryllium",
      );
    });

    it("shuffles with Fisher-Yates", (t) => {
      t.mock.method(Math, "random", () => 0);

      assert.equal(transform("shuffle", "a\nb\nc\nd"), "b\nc\nd\na");
    });

    it("reverses the current order", () => {
      assert.equal(transform("reverse", "Hydrogen\nHelium\nLithium"), "Lithium\nHelium\nHydrogen");
    });

    it("removes duplicates while retaining their first occurrence", () => {
      assert.equal(
        transform("unique", "Hydrogen\nHydrogen\nHelium\nLithium\nHelium"),
        "Hydrogen\nHelium\nLithium",
      );
    });

    it("preserves CRLF line endings while removing duplicates", () => {
      assert.equal(
        transform("unique", "Hydrogen\r\nHydrogen\r\nHelium\r\nLithium\r\n"),
        "Hydrogen\r\nHelium\r\nLithium\r\n",
      );
    });
  });

  it("removes its commands when deactivated", async () => {
    editor.setText("c\na\nb");
    await lumine.packages.deactivatePackage("sort-lines");

    dispatch("sort");

    assert.equal(editor.getText(), "c\na\nb");
  });
});
