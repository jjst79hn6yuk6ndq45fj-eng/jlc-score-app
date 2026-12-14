import { DisciplineId, PenaltyDefinition } from '../types/jlc';

/**
 * 一般安全ルールのペナルティ（全競技共通 10項目）
 * 2024年JLC公式スコアシートおよびRuleBook【表1】準拠
 * ※No.7「片手離し」のみ、枝払い競技では50点、他4種目では20点となる
 */
export function getSafetyPenalties(discipline: DisciplineId): PenaltyDefinition[] {
  const oneHandPoints = discipline === 'limbing' ? 50 : 20;
  return [
    {
      id: 'safety_1_uninvited_entry',
      no: 1,
      label: '呼び出しがないのに競技場所に入った',
      points: 50,
      inputType: 'count',
    },
    {
      id: 'safety_2_no_ppe',
      no: 2,
      label: '安全装備を装着しないでエンジンを始動、競技した',
      points: 20,
      inputType: 'count',
    },
    {
      id: 'safety_3_bad_start',
      no: 3,
      label: '落し掛け又はブレーキ掛けしないでエンジンを始動した',
      points: 30,
      inputType: 'count',
    },
    {
      id: 'safety_4_touch_chain',
      no: 4,
      label: 'エンジンをかけた状態でソーチェンに触れた',
      points: 50,
      inputType: 'count',
    },
    {
      id: 'safety_5_move_no_brake',
      no: 5,
      label: 'エンジンを掛けた状態でブレーキ掛けずに移動した',
      points: 20,
      inputType: 'count',
      note:
        discipline === 'combinedCuts' || discipline === 'precisionBucking'
          ? 'スタート時地面置き後の解除は可。1本目切離し後のブレーキ必要。回転中の移動は不可。'
          : undefined,
    },
    {
      id: 'safety_6_start_over_5min',
      no: 6,
      label: 'チェンソーを5分以内に始動できなかった',
      points: 30,
      inputType: 'toggle',
    },
    {
      id: 'safety_7_one_hand',
      no: 7,
      label: 'エンジンを掛けた状態でブレーキを掛けずに片手を離した',
      points: oneHandPoints,
      inputType: 'count',
      note: discipline === 'limbing' ? '枝払い競技では -50点/回' : undefined,
    },
    {
      id: 'safety_8_minor_injury',
      no: 8,
      label: '治療が不要なケガ',
      points: 20,
      inputType: 'count',
    },
    {
      id: 'safety_9_medical_injury',
      no: 9,
      label: '治療が必要なケガ',
      points: 50,
      inputType: 'count',
    },
    {
      id: 'safety_10_no_first_aid',
      no: 10,
      label: '応急セットを携帯していない',
      points: 0,
      inputType: 'toggle',
      specialEffect: 'noStartWarning',
      note: '点数の減点ではなく「開始は許可されない」扱い',
    },
  ];
}

/** 1. 伐倒競技（簡易方式）固有ペナルティ 15項目 */
export const FELLING_PENALTIES: PenaltyDefinition[] = [
  { id: 'fs_1_chk_over_3m', no: 1, label: '伐倒方向決定後の伐倒木の確認に3分以上かかった', points: 20, inputType: 'toggle' },
  { id: 'fs_2_early_engine', no: 2, label: '審判の合図を待たずにエンジンをかけた', points: 20, inputType: 'toggle' },
  { id: 'fs_3_flying', no: 3, label: 'フライングした（審判のスタート合図前にチェンソーに触れた）', points: 20, inputType: 'toggle' },
  { id: 'fs_4_danger_no_hinge', no: 4, label: '追いづるがない状態で危険とみなされる行為を行った（伐倒方向側に回り込んだ等）', points: 50, inputType: 'count' },
  { id: 'fs_5_peek_top', no: 5, label: '丸太の上から覗き込んだ', points: 50, inputType: 'count' },
  { id: 'fs_6_no_brake_move', no: 6, label: 'エンジンをかけた状態でブレーキをかけずにスタート及び退避した', points: 20, inputType: 'count' },
  { id: 'fs_7_no_brake_put', no: 7, label: 'エンジンをかけた状態でブレーキをかけずにチェンソーを置いた', points: 20, inputType: 'count' },
  { id: 'fs_8_recut_1cm', no: 8, label: '受け口を作る際、1cm以上の伐り直しを行った', points: 20, inputType: 'count' },
  { id: 'fs_9_notch_gap_2cm', no: 9, label: '受け口に水平伐りとななめ伐りが交わっていない2cm以上の伐り残しがある', points: 50, inputType: 'toggle' },
  { id: 'fs_10_bad_zone', no: 10, label: '退避場所が不適切であった（セーフティゾーンにいない）', points: 20, inputType: 'toggle' },
  { id: 'fs_11_bad_retreat_way', no: 11, label: '退避方法が不適切であった（伐倒木に背を向けて退避等）', points: 20, inputType: 'toggle' },
  { id: 'fs_12_tools_outside', no: 12, label: 'チェンソー及び工具等（クサビを除く）がセーフティゾーンにない', points: 20, inputType: 'toggle' },
  { id: 'fs_13_marking', no: 13, label: '伐倒木に故意にマーキングした（スパイク・故意に手で触れた等）', points: 50, inputType: 'count' },
  { id: 'fs_14_out_of_range_cut', no: 14, label: '指定範囲外で水平伐りをした', points: 100, inputType: 'toggle' },
  {
    id: 'fs_15_over_5min',
    no: 15,
    label: '競技を5分以内に終了できなかった',
    points: 0,
    inputType: 'toggle',
    specialEffect: 'zeroEvent',
    note: '※1 競技全体の得点が0点となります',
  },
];

/** 2. ソーチェン着脱競技 固有ペナルティ 7項目 */
export const CHAIN_FITTING_PENALTIES: PenaltyDefinition[] = [
  {
    id: 'cf_1_dropped_part',
    no: 1,
    label: '競技中にソーチェン、ナット、レンチ等をテーブルから落とした',
    points: 20,
    inputType: 'count',
    note: '落とした回数（個数）ごとに -20点',
  },
  { id: 'cf_2_flying', no: 2, label: 'フライングした', points: 20, inputType: 'toggle' },
  { id: 'cf_3_no_bar_flip', no: 3, label: 'バーを180°回転させなかった', points: 50, inputType: 'toggle' },
  { id: 'cf_4_loose_chain', no: 4, label: 'ソーチェンにたるみがある（ソーチェンとバーの間に隙間がある）', points: 50, inputType: 'toggle' },
  { id: 'cf_5_bleeding', no: 5, label: '競技中に出血するケガをした', points: 20, inputType: 'count' },
  { id: 'cf_6_touched_after', no: 6, label: '競技終了後、故意にソーチェン等に触れた', points: 50, inputType: 'toggle' },
  { id: 'cf_7_reinstalled', no: 7, label: '競技者の要求でソーチェンやナット等を取り付け直した', points: 50, inputType: 'toggle' },
];

/** 3. 丸太合わせ輪切り競技 固有ペナルティ 9項目 */
export const COMBINED_CUTS_PENALTIES: PenaltyDefinition[] = [
  {
    id: 'cc_1_chain_trouble',
    no: 1,
    label: 'ソーチェンがはずれる等チェンソーに不具合が生じた',
    points: 0,
    inputType: 'toggle',
    specialEffect: 'zeroTimeAndChainLink',
    note: '※1 本競技の時間点0点 ＋ ソーチェン着脱競技の得点が0点',
  },
  { id: 'cc_2_flying', no: 2, label: 'フライングした', points: 20, inputType: 'toggle' },
  {
    id: 'cc_3_side_scratch',
    no: 3,
    label: '伐り口の横に1cmを超える深さの傷を付けた',
    points: 20,
    inputType: 'count',
    maxCount: 2,
    note: '丸太ごとに1回（最大2本分）',
  },
  {
    id: 'cc_4_thickness_out',
    no: 4,
    label: '円板の厚み3〜8cmの範囲を超えている',
    points: 50,
    inputType: 'count',
    maxCount: 2,
    note: '丸太ごとに減点（0〜2本）',
  },
  {
    id: 'cc_5_under_over_red',
    no: 5,
    label: '下切りの際、赤色ラインの範囲を超えた',
    points: 50,
    inputType: 'count',
    maxCount: 2,
    note: '丸太ごとに減点（0〜2本）',
  },
  {
    id: 'cc_6_over_out_blue',
    no: 6,
    label: '上切りの際、青色（緑色）ラインの範囲外から伐り始めた',
    points: 50,
    inputType: 'count',
    maxCount: 2,
    note: '丸太ごとに減点（0〜2本）',
  },
  {
    id: 'cc_7_cut_out_red',
    no: 7,
    label: '赤色ライン外で円盤を切り離した／ガイドバー等で故意に円盤を切り離した',
    points: 50,
    inputType: 'count',
    maxCount: 2,
    note: '丸太ごとに減点（0〜2本）',
  },
  {
    id: 'cc_8_log1_fail',
    no: 8,
    label: '（1本目）上下伐りを合わせられなかった／円板を伐り落とせなかった',
    points: 0,
    inputType: 'toggle',
    specialEffect: 'zeroLog1',
    note: '※2 1本目の角度・段差の得点が0点',
  },
  {
    id: 'cc_9_log2_fail',
    no: 9,
    label: '（2本目）上下伐りを合わせられなかった／円板を伐り落とせなかった',
    points: 0,
    inputType: 'toggle',
    specialEffect: 'zeroLog2',
    note: '※2 2本目の角度・段差の得点が0点',
  },
];

/** 4. 接地丸太輪切り競技 固有ペナルティ 7項目 */
export const PRECISION_BUCKING_PENALTIES: PenaltyDefinition[] = [
  {
    id: 'pb_1_log1_board_or_uncut',
    no: 1,
    label: '（1本目）ソーチェンで敷板に傷を付けた／円板が伐り離せない',
    points: 0,
    inputType: 'toggle',
    specialEffect: 'zeroLog1',
    note: '※1※2 1本目の角度・伐り残しの得点が0点',
  },
  {
    id: 'pb_2_log2_board_or_uncut',
    no: 2,
    label: '（2本目）ソーチェンで敷板に傷を付けた／円板が伐り離せない',
    points: 0,
    inputType: 'toggle',
    specialEffect: 'zeroLog2',
    note: '※1※2 2本目の角度・伐り残しの得点が0点',
  },
  {
    id: 'pb_3_chain_trouble',
    no: 3,
    label: 'ソーチェンがはずれる等チェンソーに不具合が生じた',
    points: 0,
    inputType: 'toggle',
    specialEffect: 'zeroTimeAndChainLink',
    note: '※3 本競技の時間点0点 ＋ ソーチェン着脱競技の得点が0点',
  },
  { id: 'pb_4_flying', no: 4, label: 'フライングした', points: 20, inputType: 'toggle' },
  {
    id: 'pb_5_step_over_log',
    no: 5,
    label: '丸太間を移動する際、丸太またはストッパーを跨いだもしくは触れた',
    points: 50,
    inputType: 'count',
    note: '違反する度に -50点',
  },
  {
    id: 'pb_6_thickness_out',
    no: 6,
    label: '円板の厚みが3〜8cmの範囲を超えている／ガイドバー等で故意に円盤を切り離した',
    points: 50,
    inputType: 'count',
    maxCount: 2,
    note: '円板ごとに -50点',
  },
  {
    id: 'pb_7_moved_sawdust',
    no: 7,
    label: '競技者が故意におがくずを取り除いたり機材を移動させた',
    points: 0,
    inputType: 'toggle',
    specialEffect: 'zeroEvent',
    note: '※4 本競技全体が0点となります',
  },
];

/** 5. 枝払い競技 固有ペナルティ 7項目 */
export const LIMBING_PENALTIES: PenaltyDefinition[] = [
  { id: 'lm_1_flying', no: 1, label: 'フライングした', points: 20, inputType: 'toggle' },
  {
    id: 'lm_2_stub_over_5mm',
    no: 2,
    label: '枝の切り残しの高さが5mm以上ある',
    points: 20,
    inputType: 'count',
    note: '伐り残し1個ごとに -20点',
  },
  {
    id: 'lm_3_cut_depth_5mm',
    no: 3,
    label: '丸太に5mm以上の深さの傷を付けた',
    points: 20,
    inputType: 'count',
    note: '傷1個ごとに -20点',
  },
  {
    id: 'lm_4_cut_len_35cm',
    no: 4,
    label: '丸太に35cm以上の長さの傷を付けた',
    points: 40,
    inputType: 'count',
    note: '傷1個ごとに -40点',
  },
  {
    id: 'lm_5_missed_branch',
    no: 5,
    label: '枝を切り落とさなかった（部分的も含む）',
    points: 30,
    inputType: 'count',
    note: '伐り落とさなかった枝1本ごとに -30点',
  },
  {
    id: 'lm_6_moved_branch',
    no: 6,
    label: 'ソーチェンが回っているときに払った枝を故意に動かした',
    points: 20,
    inputType: 'count',
    note: '違反ごとに -20点',
  },
  {
    id: 'lm_7_walked_bar_near',
    no: 7,
    label: 'バーの先端が丸太の中心線より競技者側にあるときに歩いた',
    points: 20,
    inputType: 'count',
    note: '違反ごとに -20点',
  },
];
