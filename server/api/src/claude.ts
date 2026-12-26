/**
 * Kak'Igonjo avec l'API Claude d'Anthropic (26 déc. 2026, décision de Capp) : même rôle que Qwen3.8 sur RunPod,
 * choisi dans la console (interrupteur « Modèle » de l'écran IA, `ia_config.fournisseur`).
 *
 * - Bibliothèque officielle `@anthropic-ai/sdk` ; clé `ANTHROPIC_API_KEY` dans le .env du serveur, jamais ailleurs.
 * - La partie fixe du prompt (personnage, règles myènè v3 complètes) est mise en cache chez Anthropic : relue à 1/10 du prix.
 * - Pas de température (refusée par les modèles récents) : la profondeur se règle par l'effort (`low` à `max`).
 * - Outils : ceux des skills (format OpenAI) sont convertis ; la réponse complète du modèle est renvoyée telle quelle à chaque tour.
 * - Opus et Sonnet : en cas de refus de sécurité, l'API relance d'elle-même sur un autre modèle (`fallbacks: "default"`).
 * Données : aucune utilisation pour l'entraînement sans accord exprès ; conservation 30 jours au plus (politique de confidentialité).
 */
import Anthropic from '@anthropic-ai/sdk';
import type { UsageJetons } from '../../../packages/noyau/src/jetons.ts';
import type { DemandeIa, FournisseurIa, ReponseIaFournisseur } from './ia.ts';

export const MODELES_CLAUDE = ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'] as const;
export type ModeleClaude = typeof MODELES_CLAUDE[number];
export const EFFORTS_CLAUDE = ['low', 'medium', 'high'] as const;
export type EffortClaude = typeof EFFORTS_CLAUDE[number];
export const MODELE_CLAUDE_DEFAUT: ModeleClaude = 'claude-opus-5-6';
export const EFFORT_CLAUDE_DEFAUT: EffortClaude = 'medium';

/** Les modèles qui acceptent la relance automatique après un refus (Haiku 5.5 : non). */
const avecRelance = (m: string) => /^claude-(opus|sonnet)-/.test(m);
/** Place laissée à la réflexion du modèle en plus de la réponse (elle compte dans max_tokens). */
const RESERVE_REFLEXION = 12_000;

export interface DemandeClaude extends DemandeIa { effort?: EffortClaude }

type Client = Pick<Anthropic, 'beta'>;

export function fournisseurClaude(env: NodeJS.ProcessEnv, client?: Client): FournisseurIa & { repondre(o: DemandeClaude): Promise<ReponseIaFournisseur> } {
  const cl: Client = client ?? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 180_000 });
  return {
    nom: 'claude',
    async repondre(o: DemandeClaude) {
      const modele = (MODELES_CLAUDE as readonly string[]).includes(o.modele) ? o.modele : MODELE_CLAUDE_DEFAUT;
      // Prompt système : la partie fixe d'abord, marquée pour le cache ; le reste (fiche, lexique et extraits de la question) après.
      const n = o.cacheJusque ?? 0;
      const system: Anthropic.Beta.BetaTextBlockParam[] = n > 0 && n < o.systeme.length
        ? [{ type: 'text', text: o.systeme.slice(0, n), cache_control: { type: 'ephemeral' } }, { type: 'text', text: o.systeme.slice(n) }]
        : [{ type: 'text', text: o.systeme, ...(n >= o.systeme.length && n > 0 ? { cache_control: { type: 'ephemeral' as const } } : {}) }];
      const outils: Anthropic.Beta.BetaToolUnion[] | undefined = o.outils?.length && o.executerOutil
        ? o.outils.map(t => ({ name: t.function.name, description: t.function.description ?? '', input_schema: (t.function.parameters as Anthropic.Beta.BetaTool.InputSchema) ?? { type: 'object', properties: {} } }))
        : undefined;
      const messages: Anthropic.Beta.BetaMessageParam[] = o.messages.map(m => ({ role: m.role, content: m.content }));
      const usage: UsageJetons = { entree: 0, sortie: 0, cache: 0 };
      let modeleReel = modele;

      for (let tour = 0; tour < 4; tour++) {
        const r = await cl.beta.messages.create({
          model: modele,
          max_tokens: (o.maxTokens ?? 700) + RESERVE_REFLEXION,
          system,
          messages,
          output_config: { effort: o.effort ?? EFFORT_CLAUDE_DEFAUT },
          ...(outils && tour < 3 ? { tools: outils } : {}),
          ...(avecRelance(modele) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        });
        modeleReel = r.model ?? modeleReel;
        usage.entree += (r.usage.input_tokens ?? 0) + (r.usage.cache_creation_input_tokens ?? 0);
        usage.cache = (usage.cache ?? 0) + (r.usage.cache_read_input_tokens ?? 0);
        usage.sortie += r.usage.output_tokens ?? 0;

        if (r.stop_reason === 'refusal') throw new Error('claude : demande refusée');
        if (r.stop_reason === 'tool_use' && outils && o.executerOutil) {
          // La réponse entière repart (réflexion comprise), puis tous les résultats dans un seul message.
          messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.BetaContentBlockParam[] });
          const resultats: Anthropic.Beta.BetaToolResultBlockParam[] = [];
          for (const b of r.content) {
            if (b.type !== 'tool_use') continue;
            let contenu: string, erreur = false;
            try { contenu = JSON.stringify(await o.executerOutil(b.name, b.input)); }
            catch (e) { contenu = `Erreur outil : ${(e as Error).message}`; erreur = true; }
            resultats.push({ type: 'tool_result', tool_use_id: b.id, content: contenu, ...(erreur ? { is_error: true } : {}) });
          }
          messages.push({ role: 'user', content: resultats });
          continue;
        }
        const texte = r.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map(b => b.text).join('\n').trim();
        if (!texte) throw new Error(`claude : réponse vide (${r.stop_reason ?? 'forme inconnue'})`);
        return { texte, usage, modele: modeleReel, simule: false };
      }
      throw new Error('claude : boucle d\'outils non terminée après 4 tours');
    },
  };
}
