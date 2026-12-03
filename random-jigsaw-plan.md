# Random Jigsaw Cut Implementation Plan

## Goal
Replace uniform jigsaw cuts with an option for "random" cuts, allowing each piece to have varied, non-uniform edge shapes.

## Constraints
- Maintain deterministic seeding for reproducibility (cloud saves/multiplayer).

## Design Decisions
- Add a `cutStyle` field to `PuzzleConfig` with values:
  - `'classic'`: Current uniform behavior.
  - `'random'`: Varied shapes and sizes.

## Implementation Steps

### 1. Define `CutStyle` Type
- **File:** `src/types/puzzle.ts`
- **Action:** Add `CutStyle` type and update `PuzzleConfig` interface to include `cutStyle`.

### 2. Update Edge Curve Generation
- **File:** `src/engine/jigsawCut.ts`
- **Action:** Modify `buildJigsawEdgeCurve` to accept `cutStyle` and generate varied curves for `'random'`.

### 3. Update Store
- **File:** `src/store/usePuzzleStore.ts`
- **Action:** Update `startNewPuzzle` to pass `cutStyle`.

### 4. Update UI
- **File:** `src/ui/SetupWizard.tsx`
- **Action:** Add UI toggle/dropdown for cut style selection.

### 5. Multiplayer Compatibility
- **Action:** Ensure `cutStyle` is included in shared puzzle payloads for multiplayer.

## Status
- Planning phase completed.
- Implementation started but interrupted by an edit error.
- No code changes committed yet.
