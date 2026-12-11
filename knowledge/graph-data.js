/* 由 graph-data.json 自动生成的同源副本，仅用于 file:// 直接双击打开时的兜底加载 */
window.GRAPH_DATA = {
  "meta": {
    "title": "目标特性 RCS / SAR 知识图谱",
    "subtitle": "三层结构 · 规则层 → 动作层 → 语义层",
    "version": "1.0",
    "updated": "2026-11-27"
  },
  "layers": [
    {
      "id": "rule",
      "index": 1,
      "name": "规则层",
      "en": "RULE LAYER",
      "color": "#F5A93B",
      "desc": "评估准则与建模指标约束",
      "y": 3.4
    },
    {
      "id": "action",
      "index": 2,
      "name": "动作层",
      "en": "ACTION LAYER",
      "color": "#3FD3EC",
      "desc": "建模、生成与评估动作",
      "y": 0
    },
    {
      "id": "semantic",
      "index": 3,
      "name": "语义层",
      "en": "SEMANTIC LAYER",
      "color": "#5AE0A6",
      "desc": "场景、干扰与观测语义参数",
      "y": -3.4
    }
  ],
  "nodes": [
    {
      "id": "rule_confidence",
      "name": "可信度",
      "layer": "rule",
      "desc": "评估结果的可信程度，衡量模型输出与实测数据的一致性，用于判定该次评估结论是否可用。",
      "note": "取值 0~1 · 由样本量、误差分布与交叉验证共同决定"
    },
    {
      "id": "rule_time",
      "name": "评估时间",
      "layer": "rule",
      "desc": "评估所对应的时刻或时间区间，限定该次评估适用的时段与时效性。",
      "note": "时间窗 + 时效等级"
    },
    {
      "id": "rule_rcs_target",
      "name": "RCS建模指标",
      "layer": "rule",
      "desc": "RCS 建模需满足的量化指标：均值误差、起伏分布、动态范围与角度采样间隔等。",
      "note": "均值误差 / 起伏分布 / 动态范围 / 采样间隔"
    },
    {
      "id": "rule_sar_target",
      "name": "SAR建模指标",
      "layer": "rule",
      "desc": "SAR 建模需满足的指标：散射中心分布、成像分辨率、相干性与旁瓣抑制水平等。",
      "note": "散射中心 / 分辨率 / 相干性 / 旁瓣"
    },
    {
      "id": "act_rcs_model",
      "name": "RCS生成模型",
      "layer": "action",
      "desc": "图谱的核心动作节点：在规则约束下，依据语义层给定的场景与观测参数，生成目标 RCS 特性并回写评估结论。",
      "note": "输入：规则约束 + 语义参数 → 输出：RCS 特性序列"
    },
    {
      "id": "sem_sea_state",
      "name": "海况",
      "layer": "semantic",
      "desc": "海面风浪等级，决定海杂波强度、多路径反射与目标与海面的耦合散射。",
      "note": "0~9 级 · 常用 3~5 级"
    },
    {
      "id": "sem_jam_type",
      "name": "干扰类型",
      "layer": "semantic",
      "desc": "干扰的类别划分：无源干扰（箔条、角反射器）与有源干扰（噪声、欺骗）。",
      "note": "无源 / 有源 · 压制 / 欺骗"
    },
    {
      "id": "sem_chaff_cartridge",
      "name": "箔条弹",
      "layer": "semantic",
      "desc": "箔条干扰的投放实体，投放数量、投放速率与散布形态决定干扰云的几何与密度。",
      "note": "单发 / 连发 · 投放间隔与散布半径"
    },
    {
      "id": "sem_chaff_type",
      "name": "箔条类型",
      "layer": "semantic",
      "desc": "箔条的几何与材料属性（长度、直径、镀层），决定谐振频段与单根散射截面。",
      "note": "半波谐振 · 长度≈λ/2 · 镀铝/镀银"
    },
    {
      "id": "sem_band",
      "name": "电磁波段",
      "layer": "semantic",
      "desc": "雷达工作频段，直接影响散射机理、传播衰减与箔条谐振长度设计。",
      "note": "X / Ku / Ka / C 等"
    },
    {
      "id": "sem_polarization",
      "name": "极化方式",
      "layer": "semantic",
      "desc": "雷达收发极化组合，决定观测到的极化散射矩阵分量与目标极化特征。",
      "note": "HH / VV / HV / VH"
    },
    {
      "id": "sem_grazing_angle",
      "name": "入射余角",
      "layer": "semantic",
      "desc": "雷达视线与海面（或目标基准面）之间的夹角，影响后向散射强度、遮挡与多径效应。",
      "note": "0°~90° · 低余角海面散射显著"
    }
  ],
  "links": [
    {
      "source": "rule_confidence",
      "target": "act_rcs_model",
      "label": "可信度约束",
      "kind": "constraint"
    },
    {
      "source": "rule_time",
      "target": "act_rcs_model",
      "label": "评估时窗",
      "kind": "constraint"
    },
    {
      "source": "rule_rcs_target",
      "target": "act_rcs_model",
      "label": "指标约束",
      "kind": "constraint"
    },
    {
      "source": "rule_sar_target",
      "target": "act_rcs_model",
      "label": "指标约束",
      "kind": "constraint"
    },
    {
      "source": "sem_sea_state",
      "target": "act_rcs_model",
      "label": "海面背景",
      "kind": "input"
    },
    {
      "source": "sem_jam_type",
      "target": "act_rcs_model",
      "label": "干扰建模",
      "kind": "input"
    },
    {
      "source": "sem_chaff_cartridge",
      "target": "act_rcs_model",
      "label": "干扰实体",
      "kind": "input"
    },
    {
      "source": "sem_chaff_type",
      "target": "act_rcs_model",
      "label": "散射特性",
      "kind": "input"
    },
    {
      "source": "sem_band",
      "target": "act_rcs_model",
      "label": "频率参数",
      "kind": "input"
    },
    {
      "source": "sem_polarization",
      "target": "act_rcs_model",
      "label": "极化通道",
      "kind": "input"
    },
    {
      "source": "sem_grazing_angle",
      "target": "act_rcs_model",
      "label": "观测几何",
      "kind": "input"
    }
  ]
}
;
