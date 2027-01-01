import { foldSearchText } from "@t3tools/shared/path";
import { rankModelPickerSearch, type ModelPickerSearchableModel } from "./modelSearch.ts";

export {
  formatComposerModelMention,
  type ComposerModelMentionOccurrence,
  collectComposerModelMentions,
  modelMentionSlugCandidates,
  composerModelMentionCandidates,
  composerModelMentionSources,
  modelMentionLinkPattern,
  collectModelMentionsOutsideCodeBlocks,
  composerModelMentionsToPlainText,
} from "@t3tools/shared/composerModelMentions";

const COMPOSER_MODEL_MENTION_LIMIT = 8;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Mentions can't contain spaces, so `:`, `/` and `-` split words, as in `@gpt:traex`. */
function mentionSearchQueries(query: string): ReadonlyArray<string> {
  const spaced = foldSearchText(query).replace(/[:/]+/gu, " ").trim();
  const unhyphenated = spaced.replace(/-+/gu, " ").trim();
  // One letter would fill the menu with models and push files out of it.
  if (unhyphenated.replace(/\s+/gu, "").length < 2) return [];
  return unhyphenated === spaced ? [spaced] : [spaced, unhyphenated];
}

// Every word must start a word of the model's names. Fuzzy hits would push files out of the `@` menu.
function everyWordMatcher(words: string): (searchText: string) => boolean {
  const tokens = words
    .split(/\s+/u)
    .map((token) => new RegExp(`(?:^|[^\\p{L}\\p{M}\\p{N}])${escapeRegExp(token)}`, "u"));
  return (searchText) => tokens.every((token) => token.test(searchText));
}

/** Tests a match's `searchText` against another query by the rule `rankComposerModelMentions` uses. */
export function composerModelMentionMatcher(query: string): (searchText: string) => boolean {
  const matchers = mentionSearchQueries(query).map(everyWordMatcher);
  return (searchText) => matchers.some((matches) => matches(searchText));
}

/** Returns the models matching an `@` mention, best first. A bare `@` matches none. */
export function rankComposerModelMentions<T>(
  candidates: ReadonlyArray<T>,
  query: string,
  toSearchable: (candidate: T) => ModelPickerSearchableModel,
): Array<{ readonly candidate: T; readonly searchText: string }> {
  for (const words of mentionSearchQueries(query)) {
    const matches = everyWordMatcher(words);
    const literal = candidates.flatMap((candidate) => {
      const model = toSearchable(candidate);
      const searchText = foldSearchText(
        [
          model.name,
          model.shortName,
          model.slug,
          model.subProvider,
          model.driverKind,
          model.providerDisplayName,
        ].join(" "),
      );
      return matches(searchText) ? [{ candidate, searchText }] : [];
    });
    const ranked = rankModelPickerSearch(literal, words, ({ candidate }) =>
      toSearchable(candidate),
    );
    if (ranked.length > 0) return ranked.slice(0, COMPOSER_MODEL_MENTION_LIMIT);
  }
  return [];
}
