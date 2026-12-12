const { Range } = require("lumine");

module.exports = class RangeFinder {
  static rangesFor(editor, selections) {
    return new RangeFinder(editor).ranges(selections);
  }

  constructor(editor) {
    this.editor = editor;
  }

  ranges(selections = this.editor.getSelectedBufferRanges()) {
    const ranges = [];
    for (const selection of selections) {
      if (!selection.isEmpty()) ranges.push(this.sortableRangeFrom(selection));
    }
    if (ranges.length === 0) {
      return [this.sortableRangeFrom(this.sortableRangeForEntireBuffer())];
    }
    if (ranges.length === 1) return ranges;
    ranges.sort((a, b) => a.start.row - b.start.row || a.end.row - b.end.row);
    const merged = [];
    for (const range of ranges) {
      const previous = merged.at(-1);
      // Disjoint partial selections can expand onto the same buffer row.
      // Processing it twice can reuse an end column that the first edit moved.
      if (previous && range.start.row <= previous.end.row) {
        merged[merged.length - 1] = previous.union(range);
      } else {
        merged.push(range);
      }
    }
    return merged;
  }

  sortableRangeForEntireBuffer() {
    return this.editor.getBuffer().getRange();
  }

  sortableRangeFrom(selectionRange) {
    const startRow = selectionRange.start.row;
    const endRow = endRowForSelectionRange(selectionRange);
    const endColumn = this.editor.getBuffer().lineLengthForRow(endRow);

    return new Range([startRow, 0], [endRow, endColumn]);
  }
};

function endRowForSelectionRange(selectionRange) {
  const { row, column } = selectionRange.end;

  return column === 0 ? Math.max(0, row - 1) : row;
}
