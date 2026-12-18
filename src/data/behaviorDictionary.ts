import {
  AUTHOR_ROLE_LABELS,
  BehaviorTag,
  InterventionResponse,
  ObservationLog,
  StrategyTag,
} from '../types/schema';

export const CONTEXT_TAGS: string[] = [
  '國語課',
  '數學課',
  '抄聯絡簿',
  '課堂作業/考卷',
  '下課/同儕活動',
  '早自習/午休',
  '科任課',
  '其他情境',
];

export const DURATION_PRESETS: number[] = [10, 20, 30, 40];

export const BEHAVIOR_TAGS: BehaviorTag[] = [
  // 1. 學業學習困難 (academic)
  {
    id: 'acad_word_decode',
    category: 'academic',
    domain: '識字/拼音',
    plainLabel: '認字困難或拼音常出錯',
    objectivePhrase: '認讀課文常見字詞時容易混淆相似字形，或拼讀注音聲韻母仍有困難，需教師逐字提示',
    recommendedStrategyIds: ['strat_visual_cue', 'strat_oral_read', 'strat_small_group'],
  },
  {
    id: 'acad_word_forget',
    category: 'academic',
    domain: '識字/拼音',
    plainLabel: '生字剛教過就忘記',
    objectivePhrase: '對已反覆練習之生字記憶保留度偏低，隔日或換情境辨識時仍無法正確指認',
    recommendedStrategyIds: ['strat_visual_cue', 'strat_small_group', 'strat_parent_sync'],
  },
  {
    id: 'acad_read_fluency',
    category: 'academic',
    domain: '閱讀流暢/理解',
    plainLabel: '唸課文漏字、跳行或卡頓',
    objectivePhrase: '朗讀文本時出現跳行、漏字、加字或斷句不順情形，閱讀流暢度明顯落後同儕',
    recommendedStrategyIds: ['strat_oral_read', 'strat_visual_cue', 'strat_peer_tutor'],
  },
  {
    id: 'acad_read_comp',
    category: 'academic',
    domain: '閱讀流暢/理解',
    plainLabel: '唸完題目聽不懂意思',
    objectivePhrase: '雖能逐字唸出題幹或短文，但無法擷取關鍵訊息或回答基本文意理解問題',
    recommendedStrategyIds: ['strat_oral_read', 'strat_visual_cue', 'strat_time_adjust'],
  },
  {
    id: 'acad_write_struct',
    category: 'academic',
    domain: '寫字/部件結構',
    plainLabel: '寫字鏡像、部件顛倒或常缺筆畫',
    objectivePhrase: '書寫國字時經常出現部件左右顛倒、筆畫增減或字體超出格子比例不均等情形',
    recommendedStrategyIds: ['strat_visual_cue', 'strat_time_adjust', 'strat_small_group'],
  },
  {
    id: 'acad_write_copy',
    category: 'academic',
    domain: '寫字/部件結構',
    plainLabel: '抄寫黑板或聯絡簿極慢且漏字',
    objectivePhrase: '遠距抄寫黑板或聯絡簿內容速度顯著偏慢，且常遺漏字詞或抄錯行次',
    recommendedStrategyIds: ['strat_seat_adjust', 'strat_visual_cue', 'strat_peer_tutor'],
  },
  {
    id: 'acad_write_expr',
    category: 'academic',
    domain: '書寫表達',
    plainLabel: '造句或短文寫不出來／語句破碎',
    objectivePhrase: '進行造句或短文寫作時難以組織完整語句，內容顯著簡略或邏輯不連貫',
    recommendedStrategyIds: ['strat_visual_cue', 'strat_time_adjust', 'strat_small_group'],
  },
  {
    id: 'acad_math_calc',
    category: 'academic',
    domain: '數學計算/應用推理',
    plainLabel: '加減乘除進退位常算錯',
    objectivePhrase: '執行基礎四則運算時，對位值概念或進退位規則掌握不穩，計算正確率偏低',
    recommendedStrategyIds: ['strat_visual_cue', 'strat_small_group', 'strat_time_adjust'],
  },
  {
    id: 'acad_math_word',
    category: 'academic',
    domain: '數學計算/應用推理',
    plainLabel: '數學應用題看不懂、不會列式',
    objectivePhrase: '面對文字應用題無法轉化題意為正確算式，常隨意套用運算符號或空白未作答',
    recommendedStrategyIds: ['strat_oral_read', 'strat_visual_cue', 'strat_small_group'],
  },

  // 2. 情緒行為與專注 (behavior)
  {
    id: 'beh_attn_distract',
    category: 'behavior',
    domain: '注意力分散',
    plainLabel: '上課容易分心發呆、玩文具',
    objectivePhrase: '課堂中容易受周遭聲響或手中物品干擾而離題發呆，單次持續專注時間短暫',
    recommendedStrategyIds: ['strat_seat_adjust', 'strat_visual_cue', 'strat_pbs'],
  },
  {
    id: 'beh_attn_unfinished',
    category: 'behavior',
    domain: '注意力分散',
    plainLabel: '作業常寫一半停住、忘東忘西',
    objectivePhrase: '獨立完成課堂任務時容易中斷停滯，且經常遺漏課本、作業或日常物品',
    recommendedStrategyIds: ['strat_visual_cue', 'strat_time_adjust', 'strat_peer_tutor'],
  },
  {
    id: 'beh_imp_outburst',
    category: 'behavior',
    domain: '衝動/情緒調節',
    plainLabel: '遇到挫折容易爆氣、哭鬧或摔東西',
    objectivePhrase: '面對課業挫折或不如預期情境時，情緒反應強烈且不易自行平復，出現哭泣、怒吼或拍打桌面行為',
    recommendedStrategyIds: ['strat_pbs', 'strat_time_adjust', 'strat_parent_sync'],
  },
  {
    id: 'beh_imp_interrupt',
    category: 'behavior',
    domain: '衝動/情緒調節',
    plainLabel: '常插嘴搶答、無法等待輪流',
    objectivePhrase: '課堂討論或排隊活動中難以等待輪流，頻繁未舉手即發言或打斷他人談話',
    recommendedStrategyIds: ['strat_pbs', 'strat_seat_adjust', 'strat_visual_cue'],
  },
  {
    id: 'beh_rule_leave',
    category: 'behavior',
    domain: '課堂常規/指令遵循',
    plainLabel: '常離座走動或難以跟上團體指令',
    objectivePhrase: '未經允許頻繁離座走動，或對班級口頭多步驟指令無法立即執行，需個別重複提醒',
    recommendedStrategyIds: ['strat_seat_adjust', 'strat_visual_cue', 'strat_pbs'],
  },
  {
    id: 'beh_peer_conflict',
    category: 'behavior',
    domain: '同儕互動衝突',
    plainLabel: '容易與同學起口角或推擠衝突',
    objectivePhrase: '於分組活動或下課互動時，因誤解他人意圖或規則爭執而與同儕產生言語衝突或肢體推擠',
    recommendedStrategyIds: ['strat_pbs', 'strat_peer_tutor', 'strat_parent_sync'],
  },

  // 3. 社交溝通觀察 (social)
  {
    id: 'soc_eye_response',
    category: 'social',
    domain: '互動眼神/回應',
    plainLabel: '叫名字少回應、較少眼神接觸',
    objectivePhrase: '與師長或同儕互動時眼神接觸頻率偏低，呼喚姓名或發起對話時常無明顯回應',
    recommendedStrategyIds: ['strat_seat_adjust', 'strat_visual_cue', 'strat_peer_tutor'],
  },
  {
    id: 'soc_verbal_expr',
    category: 'social',
    domain: '口語表達/理解',
    plainLabel: '答非所問、聽不懂弦外之音或玩笑',
    objectivePhrase: '對話時容易離題或僅依字面意義理解語句，對隱喻、玩笑或他人表情線索判讀困難',
    recommendedStrategyIds: ['strat_visual_cue', 'strat_pbs', 'strat_peer_tutor'],
  },
  {
    id: 'soc_rigidity',
    category: 'social',
    domain: '固著行為',
    plainLabel: '行程變動就焦慮不安／堅持固定順序',
    objectivePhrase: '當課表、座位或常規流程臨時調整時出現明顯焦慮或抗拒，堅持依既定順序行事',
    recommendedStrategyIds: ['strat_visual_cue', 'strat_pbs', 'strat_parent_sync'],
  },
];

export const STRATEGY_TAGS: StrategyTag[] = [
  {
    id: 'strat_seat_adjust',
    category: 'all',
    plainLabel: '調整座位（前排／減少干擾）',
    objectivePhrase: '調整座位至教師鄰近處並遠離窗邊或走道干擾源，以利即時提醒與視覺專注',
  },
  {
    id: 'strat_visual_cue',
    category: 'all',
    plainLabel: '視覺提示與步驟分解',
    objectivePhrase: '提供視覺結構提示、重點畫線、任務步驟分解卡或範例對照',
  },
  {
    id: 'strat_time_adjust',
    category: 'all',
    plainLabel: '延長時間或分段減量作業',
    objectivePhrase: '適度延長作答時間並將作業拆分為短段落減量完成，降低挫折感',
  },
  {
    id: 'strat_oral_read',
    category: 'academic',
    plainLabel: '口語報讀或指讀輔助',
    objectivePhrase: '提供題目口語報讀、指讀尺或標註關鍵字輔助理解題意',
  },
  {
    id: 'strat_small_group',
    category: 'academic',
    plainLabel: '一對一或課間補救指導',
    objectivePhrase: '利用課間或學習扶助時段進行個別化示範與即時回饋練習',
  },
  {
    id: 'strat_pbs',
    category: 'behavior',
    plainLabel: '正向鼓勵／代幣制／冷靜角',
    objectivePhrase: '運用具體正向口頭回饋、即時集點增強或提供結構化情緒緩和空間',
  },
  {
    id: 'strat_peer_tutor',
    category: 'all',
    plainLabel: '同儕小老師配對協助',
    objectivePhrase: '安排正向同儕小老師進行結構化配對，協助核對聯絡簿與課堂任務進度',
  },
  {
    id: 'strat_parent_sync',
    category: 'all',
    plainLabel: '親師溝通與家庭配合',
    objectivePhrase: '透過聯絡簿或電話與家長同步在校觀察重點，協調家庭端分段複習與作息支持',
  },
];

const RESPONSE_NARRATIVE_MAP: Record<InterventionResponse, string> = {
  none: '介入後當次尚無明顯改善，仍需持續觀察並評估調整策略',
  brief: '介入後呈現短暫改善，但撤除提示後行為或困難仍易反覆出現',
  clear: '介入後呈現明顯改善，學生能於支持下完成當次目標任務',
};

export function getBehaviorTagById(id: string): BehaviorTag | undefined {
  return BEHAVIOR_TAGS.find((t) => t.id === id);
}

export function getStrategyTagById(id: string): StrategyTag | undefined {
  return STRATEGY_TAGS.find((t) => t.id === id);
}

export function formatDateZh(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

/**
 * 白話轉專業敘述引擎：
 * 將原子化觀察紀錄轉換為客觀、去標籤化、可直接貼入縣市特教轉介表的敘述句。
 */
export function translateObservationToNarrative(log: ObservationLog): string {
  const dateStr = formatDateZh(log.occurredAt);
  const roleLabel = AUTHOR_ROLE_LABELS[log.authorRole] ?? '教師';

  const behaviorPhrases = log.behaviorTagIds
    .map((id) => getBehaviorTagById(id)?.objectivePhrase)
    .filter((p): p is string => Boolean(p));

  const strategyPhrases = log.strategyTagIds
    .map((id) => getStrategyTagById(id)?.objectivePhrase)
    .filter((p): p is string => Boolean(p));

  const behaviorPart =
    behaviorPhrases.length > 0
      ? `觀察到學生出現「${behaviorPhrases.join('；')}」之情形`
      : '進行課堂學習與行為觀察';

  const strategyPart =
    strategyPhrases.length > 0
      ? `；${roleLabel}採取「${strategyPhrases.join('、')}」等介入策略`
      : '';

  const responsePart = `，${RESPONSE_NARRATIVE_MAP[log.response]}。`;

  const notePart = log.note.trim() ? `（補充紀錄：${log.note.trim()}）` : '';

  return `於 ${dateStr} ${log.contextTag}（約 ${log.durationMinutes} 分鐘），${behaviorPart}${strategyPart}${responsePart}${notePart}`;
}
