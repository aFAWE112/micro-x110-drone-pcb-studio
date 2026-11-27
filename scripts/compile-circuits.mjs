// scripts/compile-circuits.tsx
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { Circuit } from "@tscircuit/core";
import {
  convertCircuitJsonToPcbSvg,
  convertCircuitJsonToSchematicSvg,
  convertCircuitJsonToAssemblySvg
} from "circuit-to-svg";

// src/circuits/Lv1BeginnerBoard.tsx
import { jsx, jsxs } from "react/jsx-runtime";
var LV1_TSX_SOURCE = `// Lv.1 Beginner \u2014 MICRO-X110 4-Channel MOSFET Motor Driver Carrier (tscircuit TSX)
export const Lv1BeginnerBoard = () => (
  <board width="36mm" height="36mm" routingDisabled={false}>
    {/* Battery PH2.0 Input & 470uF Bulk Reservoir Cap */}
    <pinheader name="J_BATT" pinCount={2} pitch="2.0mm" pcbX={0} pcbY={-14}
      pinLabels={{ pin1: "VBAT", pin2: "GND" }} />
    <capacitor name="C_BULK" capacitance="470uF" footprint="1206" pcbX={-8} pcbY={-13} />

    {/* ESP32-S2 Mini PWM Control Header */}
    <pinheader name="J_MCU" pinCount={6} pitch="2.54mm" pcbX={0} pcbY={0}
      pinLabels={{ pin1: "PWM1", pin2: "PWM2", pin3: "PWM3", pin4: "PWM4", pin5: "VBAT", pin6: "GND" }} />

    {/* 4x Low-Side N-Channel MOSFET Channels (SI2302 + 10k Pull-Down + 1N5819 Flyback) */}
    <mosfet name="Q1" channelType="n" mosfetMode="enhancement" footprint="sot23" pcbX={-12} pcbY={11} />
    <resistor name="R1" resistance="10k" footprint="0805" pcbX={-12} pcbY={5} />
    <diode name="D1" footprint="sod123" pcbX={-6} pcbY={11} />

    <mosfet name="Q2" channelType="n" mosfetMode="enhancement" footprint="sot23" pcbX={12} pcbY={11} />
    <resistor name="R2" resistance="10k" footprint="0805" pcbX={12} pcbY={5} />
    <diode name="D2" footprint="sod123" pcbX={6} pcbY={11} />

    <mosfet name="Q3" channelType="n" mosfetMode="enhancement" footprint="sot23" pcbX={-12} pcbY={-7} />
    <resistor name="R3" resistance="10k" footprint="0805" pcbX={-12} pcbY={-2} />
    <diode name="D3" footprint="sod123" pcbX={-6} pcbY={-7} />

    <mosfet name="Q4" channelType="n" mosfetMode="enhancement" footprint="sot23" pcbX={12} pcbY={-7} />
    <resistor name="R4" resistance="10k" footprint="0805" pcbX={12} pcbY={-2} />
    <diode name="D4" footprint="sod123" pcbX={6} pcbY={-7} />

    {/* Power & Signal Traces */}
    <trace from=".J_BATT > .pin1" to=".C_BULK > .pin1" />
    <trace from=".J_BATT > .pin2" to=".C_BULK > .pin2" />
    <trace from=".J_MCU > .pin1" to=".Q1 > .gate" />
    <trace from=".Q1 > .gate" to=".R1 > .pin1" />
    <trace from=".R1 > .pin2" to=".J_BATT > .pin2" />
    <trace from=".Q1 > .source" to=".J_BATT > .pin2" />
    <trace from=".Q1 > .drain" to=".D1 > .anode" />
    <trace from=".D1 > .cathode" to=".J_BATT > .pin1" />
  </board>
);`;
var Lv1BeginnerBoard = () => /* @__PURE__ */ jsxs("board", { width: "36mm", height: "36mm", children: [
  /* @__PURE__ */ jsx(
    "pinheader",
    {
      name: "J_BATT",
      pinCount: 2,
      pitch: "2.0mm",
      pcbX: 0,
      pcbY: -14,
      pinLabels: { pin1: "VBAT", pin2: "GND" }
    }
  ),
  /* @__PURE__ */ jsx("capacitor", { name: "C_BULK", capacitance: "470uF", footprint: "1206", pcbX: -8, pcbY: -13 }),
  /* @__PURE__ */ jsx(
    "pinheader",
    {
      name: "J_MCU",
      pinCount: 6,
      pitch: "2.54mm",
      pcbX: 0,
      pcbY: 1,
      pinLabels: {
        pin1: "PWM1",
        pin2: "PWM2",
        pin3: "PWM3",
        pin4: "PWM4",
        pin5: "VBAT",
        pin6: "GND"
      }
    }
  ),
  /* @__PURE__ */ jsx("mosfet", { name: "Q1", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: -12, pcbY: 11 }),
  /* @__PURE__ */ jsx("resistor", { name: "R1", resistance: "10k", footprint: "0805", pcbX: -12, pcbY: 6 }),
  /* @__PURE__ */ jsx("diode", { name: "D1", footprint: "sod123", pcbX: -6, pcbY: 11 }),
  /* @__PURE__ */ jsx("mosfet", { name: "Q2", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: 12, pcbY: 11 }),
  /* @__PURE__ */ jsx("resistor", { name: "R2", resistance: "10k", footprint: "0805", pcbX: 12, pcbY: 6 }),
  /* @__PURE__ */ jsx("diode", { name: "D2", footprint: "sod123", pcbX: 6, pcbY: 11 }),
  /* @__PURE__ */ jsx("mosfet", { name: "Q3", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: -12, pcbY: -7 }),
  /* @__PURE__ */ jsx("resistor", { name: "R3", resistance: "10k", footprint: "0805", pcbX: -12, pcbY: -2 }),
  /* @__PURE__ */ jsx("diode", { name: "D3", footprint: "sod123", pcbX: -6, pcbY: -7 }),
  /* @__PURE__ */ jsx("mosfet", { name: "Q4", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: 12, pcbY: -7 }),
  /* @__PURE__ */ jsx("resistor", { name: "R4", resistance: "10k", footprint: "0805", pcbX: 12, pcbY: -2 }),
  /* @__PURE__ */ jsx("diode", { name: "D4", footprint: "sod123", pcbX: 6, pcbY: -7 }),
  /* @__PURE__ */ jsx("trace", { from: ".J_BATT > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx("trace", { from: ".J_BATT > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".C_BULK > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx("trace", { from: ".C_BULK > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".J_MCU > .pin5", to: "net.VBAT" }),
  /* @__PURE__ */ jsx("trace", { from: ".J_MCU > .pin6", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".J_MCU > .pin1", to: ".Q1 > .gate" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q1 > .gate", to: ".R1 > .pin1" }),
  /* @__PURE__ */ jsx("trace", { from: ".R1 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q1 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q1 > .drain", to: ".D1 > .anode" }),
  /* @__PURE__ */ jsx("trace", { from: ".D1 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx("trace", { from: ".J_MCU > .pin2", to: ".Q2 > .gate" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q2 > .gate", to: ".R2 > .pin1" }),
  /* @__PURE__ */ jsx("trace", { from: ".R2 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q2 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q2 > .drain", to: ".D2 > .anode" }),
  /* @__PURE__ */ jsx("trace", { from: ".D2 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx("trace", { from: ".J_MCU > .pin3", to: ".Q3 > .gate" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q3 > .gate", to: ".R3 > .pin1" }),
  /* @__PURE__ */ jsx("trace", { from: ".R3 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q3 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q3 > .drain", to: ".D3 > .anode" }),
  /* @__PURE__ */ jsx("trace", { from: ".D3 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx("trace", { from: ".J_MCU > .pin4", to: ".Q4 > .gate" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q4 > .gate", to: ".R4 > .pin1" }),
  /* @__PURE__ */ jsx("trace", { from: ".R4 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q4 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx("trace", { from: ".Q4 > .drain", to: ".D4 > .anode" }),
  /* @__PURE__ */ jsx("trace", { from: ".D4 > .cathode", to: "net.VBAT" })
] });

// src/circuits/Lv2IntermediateSmdBoard.tsx
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
var LV2_TSX_SOURCE = `// Lv.2 Intermediate \u2014 2-Layer All-SMD Carrier + Decoupling & I2C Bus (tscircuit TSX)
export const Lv2IntermediateSmdBoard = () => (
  <board width="42mm" height="38mm" layers={2}>
    <pinheader name="J_BATT" pinCount={2} pitch="2.0mm" pcbX={0} pcbY={-15}
      pinLabels={{ pin1: "VBAT", pin2: "GND" }} />
    <capacitor name="C_BULK" capacitance="470uF" footprint="1206" pcbX={-10} pcbY={-15} />
    <capacitor name="C_DEC" capacitance="100nF" footprint="0603" pcbX={10} pcbY={-15} />

    {/* ESP32-S2 & GY-521 I2C Headers */}
    <pinheader name="J_MCU" pinCount={8} pitch="2.54mm" pcbX={0} pcbY={0}
      pinLabels={{ pin1: "M1", pin2: "M2", pin3: "M3", pin4: "M4", pin5: "SDA", pin6: "SCL", pin7: "V33", pin8: "GND" }} />
    <pinheader name="J_IMU" pinCount={4} pitch="2.54mm" pcbX={0} pcbY={12}
      pinLabels={{ pin1: "V33", pin2: "GND", pin3: "SCL", pin4: "SDA" }} />

    {/* 4x SMD 0603 / SOT-23 / SOD-123 Motor Stages with Zero Courtyard Overlap */}
    <mosfet name="Q1" channelType="n" mosfetMode="enhancement" footprint="sot23" pcbX={-16} pcbY={13} />
    <resistor name="R1" resistance="10k" footprint="0603" pcbX={-16} pcbY={7} />
    <diode name="D1" footprint="sod123" pcbX={-10} pcbY={13} />
    ... (Q2..Q4 mirrored at 4 corners)
  </board>
);`;
var Lv2IntermediateSmdBoard = () => /* @__PURE__ */ jsxs2("board", { width: "42mm", height: "38mm", layers: 2, children: [
  /* @__PURE__ */ jsx2(
    "pinheader",
    {
      name: "J_BATT",
      pinCount: 2,
      pitch: "2.0mm",
      pcbX: 0,
      pcbY: -15,
      pinLabels: { pin1: "VBAT", pin2: "GND" }
    }
  ),
  /* @__PURE__ */ jsx2("capacitor", { name: "C_BULK", capacitance: "470uF", footprint: "1206", pcbX: -9, pcbY: -15 }),
  /* @__PURE__ */ jsx2("capacitor", { name: "C_DEC", capacitance: "100nF", footprint: "0603", pcbX: 9, pcbY: -15 }),
  /* @__PURE__ */ jsx2(
    "pinheader",
    {
      name: "J_MCU",
      pinCount: 8,
      pitch: "2.54mm",
      pcbX: 0,
      pcbY: 0,
      pinLabels: {
        pin1: "M1",
        pin2: "M2",
        pin3: "M3",
        pin4: "M4",
        pin5: "SDA",
        pin6: "SCL",
        pin7: "V33",
        pin8: "GND"
      }
    }
  ),
  /* @__PURE__ */ jsx2(
    "pinheader",
    {
      name: "J_IMU",
      pinCount: 4,
      pitch: "2.54mm",
      pcbX: 0,
      pcbY: 12,
      pinLabels: { pin1: "V33", pin2: "GND", pin3: "SCL", pin4: "SDA" }
    }
  ),
  /* @__PURE__ */ jsx2("mosfet", { name: "Q1", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: -16, pcbY: 13 }),
  /* @__PURE__ */ jsx2("resistor", { name: "R1", resistance: "10k", footprint: "0603", pcbX: -16, pcbY: 7 }),
  /* @__PURE__ */ jsx2("diode", { name: "D1", footprint: "sod123", pcbX: -10, pcbY: 13 }),
  /* @__PURE__ */ jsx2("mosfet", { name: "Q2", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: 16, pcbY: 13 }),
  /* @__PURE__ */ jsx2("resistor", { name: "R2", resistance: "10k", footprint: "0603", pcbX: 16, pcbY: 7 }),
  /* @__PURE__ */ jsx2("diode", { name: "D2", footprint: "sod123", pcbX: 10, pcbY: 13 }),
  /* @__PURE__ */ jsx2("mosfet", { name: "Q3", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: -16, pcbY: -11 }),
  /* @__PURE__ */ jsx2("resistor", { name: "R3", resistance: "10k", footprint: "0603", pcbX: -16, pcbY: -5 }),
  /* @__PURE__ */ jsx2("diode", { name: "D3", footprint: "sod123", pcbX: -10, pcbY: -9 }),
  /* @__PURE__ */ jsx2("mosfet", { name: "Q4", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: 16, pcbY: -11 }),
  /* @__PURE__ */ jsx2("resistor", { name: "R4", resistance: "10k", footprint: "0603", pcbX: 16, pcbY: -5 }),
  /* @__PURE__ */ jsx2("diode", { name: "D4", footprint: "sod123", pcbX: 10, pcbY: -9 }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_BATT > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_BATT > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".C_BULK > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx2("trace", { from: ".C_BULK > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".C_DEC > .pin1", to: "net.V33" }),
  /* @__PURE__ */ jsx2("trace", { from: ".C_DEC > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_MCU > .pin5", to: ".J_IMU > .pin4" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_MCU > .pin6", to: ".J_IMU > .pin3" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_MCU > .pin7", to: "net.V33" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_IMU > .pin1", to: "net.V33" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_MCU > .pin8", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_IMU > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_MCU > .pin1", to: ".Q1 > .gate" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q1 > .gate", to: ".R1 > .pin1" }),
  /* @__PURE__ */ jsx2("trace", { from: ".R1 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q1 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q1 > .drain", to: ".D1 > .anode" }),
  /* @__PURE__ */ jsx2("trace", { from: ".D1 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_MCU > .pin2", to: ".Q2 > .gate" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q2 > .gate", to: ".R2 > .pin1" }),
  /* @__PURE__ */ jsx2("trace", { from: ".R2 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q2 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q2 > .drain", to: ".D2 > .anode" }),
  /* @__PURE__ */ jsx2("trace", { from: ".D2 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_MCU > .pin3", to: ".Q3 > .gate" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q3 > .gate", to: ".R3 > .pin1" }),
  /* @__PURE__ */ jsx2("trace", { from: ".R3 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q3 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q3 > .drain", to: ".D3 > .anode" }),
  /* @__PURE__ */ jsx2("trace", { from: ".D3 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx2("trace", { from: ".J_MCU > .pin4", to: ".Q4 > .gate" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q4 > .gate", to: ".R4 > .pin1" }),
  /* @__PURE__ */ jsx2("trace", { from: ".R4 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q4 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx2("trace", { from: ".Q4 > .drain", to: ".D4 > .anode" }),
  /* @__PURE__ */ jsx2("trace", { from: ".D4 > .cathode", to: "net.VBAT" })
] });

// src/circuits/Lv3AdvancedIntegratedFC.tsx
import { jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
var LV3_TSX_SOURCE = `// Lv.3 Advanced \u2014 Integrated MCU + Onboard Center IMU + 3.3V LDO + VBAT Sense + USB-C CC (tscircuit TSX)
export const Lv3AdvancedIntegratedFC = () => (
  <board width="44mm" height="42mm" layers={2}>
    {/* Bare Integrated MCU (ESP32-S2) & Central CoG IMU (MPU6050) */}
    <chip name="U_MCU" footprint="soic16" pcbX={0} pcbY={-5} />
    <chip name="U_IMU" footprint="soic8" pcbX={0} pcbY={6} />

    {/* Onboard 3.3V LDO (ME6211) + Local 100nF Decoupling MLCCs */}
    <chip name="U_LDO" footprint="sot23_5" pcbX={-7} pcbY={-16} />
    <capacitor name="C_MCU" capacitance="100nF" footprint="0402" pcbX={-7} pcbY={-5} />
    <capacitor name="C_IMU" capacitance="100nF" footprint="0402" pcbX={-7} pcbY={6} />

    {/* VBAT Voltage Divider (100k / 100k -> ADC) & USB-C 5.1k CC Resistors */}
    <resistor name="R_VB1" resistance="100k" footprint="0402" pcbX={8} pcbY={-5} />
    <resistor name="R_VB2" resistance="100k" footprint="0402" pcbX={8} pcbY={-9} />
    <resistor name="R_CC1" resistance="5.1k" footprint="0402" pcbX={-2} pcbY={-17} />
    <resistor name="R_CC2" resistance="5.1k" footprint="0402" pcbX={3} pcbY={-17} />
  </board>
);`;
var Lv3AdvancedIntegratedFC = () => /* @__PURE__ */ jsxs3("board", { width: "44mm", height: "42mm", layers: 2, children: [
  /* @__PURE__ */ jsx3(
    "chip",
    {
      name: "U_MCU",
      footprint: "soic16",
      pcbX: 0,
      pcbY: -5,
      pinLabels: {
        pin1: "V33",
        pin2: "GND",
        pin3: "PWM1",
        pin4: "PWM2",
        pin5: "PWM3",
        pin6: "PWM4",
        pin7: "SDA",
        pin8: "SCL",
        pin9: "ADC_BAT",
        pin10: "USB_DP",
        pin11: "USB_DM",
        pin12: "LED",
        pin13: "NC1",
        pin14: "NC2",
        pin15: "NC3",
        pin16: "NC4"
      }
    }
  ),
  /* @__PURE__ */ jsx3(
    "chip",
    {
      name: "U_IMU",
      footprint: "soic8",
      pcbX: 0,
      pcbY: 7,
      pinLabels: {
        pin1: "VDD",
        pin2: "GND",
        pin3: "SDA",
        pin4: "SCL",
        pin5: "INT",
        pin6: "AD0",
        pin7: "NC1",
        pin8: "NC2"
      }
    }
  ),
  /* @__PURE__ */ jsx3(
    "chip",
    {
      name: "U_LDO",
      footprint: "sot23_5",
      pcbX: -7,
      pcbY: -16,
      pinLabels: { pin1: "VIN", pin2: "GND", pin3: "EN", pin4: "NC", pin5: "VOUT" }
    }
  ),
  /* @__PURE__ */ jsx3("capacitor", { name: "C_LDO_IN", capacitance: "10uF", footprint: "0603", pcbX: -13, pcbY: -16 }),
  /* @__PURE__ */ jsx3("capacitor", { name: "C_MCU", capacitance: "100nF", footprint: "0402", pcbX: -8, pcbY: -5 }),
  /* @__PURE__ */ jsx3("capacitor", { name: "C_IMU", capacitance: "100nF", footprint: "0402", pcbX: -8, pcbY: 7 }),
  /* @__PURE__ */ jsx3("resistor", { name: "R_VB1", resistance: "100k", footprint: "0402", pcbX: 8, pcbY: -4 }),
  /* @__PURE__ */ jsx3("resistor", { name: "R_VB2", resistance: "100k", footprint: "0402", pcbX: 8, pcbY: -8 }),
  /* @__PURE__ */ jsx3("resistor", { name: "R_CC1", resistance: "5.1k", footprint: "0402", pcbX: -1, pcbY: -17 }),
  /* @__PURE__ */ jsx3("resistor", { name: "R_CC2", resistance: "5.1k", footprint: "0402", pcbX: 4, pcbY: -17 }),
  /* @__PURE__ */ jsx3(
    "pinheader",
    {
      name: "J_BATT",
      pinCount: 2,
      pitch: "2.0mm",
      pcbX: 11,
      pcbY: -17,
      pinLabels: { pin1: "VBAT", pin2: "GND" }
    }
  ),
  /* @__PURE__ */ jsx3("mosfet", { name: "Q1", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: -17, pcbY: 15 }),
  /* @__PURE__ */ jsx3("diode", { name: "D1", footprint: "sod123", pcbX: -10, pcbY: 15 }),
  /* @__PURE__ */ jsx3("resistor", { name: "R1", resistance: "10k", footprint: "0402", pcbX: -17, pcbY: 9 }),
  /* @__PURE__ */ jsx3("mosfet", { name: "Q2", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: 17, pcbY: 15 }),
  /* @__PURE__ */ jsx3("diode", { name: "D2", footprint: "sod123", pcbX: 10, pcbY: 15 }),
  /* @__PURE__ */ jsx3("resistor", { name: "R2", resistance: "10k", footprint: "0402", pcbX: 17, pcbY: 9 }),
  /* @__PURE__ */ jsx3("mosfet", { name: "Q3", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: -17, pcbY: -10 }),
  /* @__PURE__ */ jsx3("diode", { name: "D3", footprint: "sod123", pcbX: -17, pcbY: -2 }),
  /* @__PURE__ */ jsx3("resistor", { name: "R3", resistance: "10k", footprint: "0402", pcbX: -12, pcbY: -10 }),
  /* @__PURE__ */ jsx3("mosfet", { name: "Q4", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: 17, pcbY: -10 }),
  /* @__PURE__ */ jsx3("diode", { name: "D4", footprint: "sod123", pcbX: 17, pcbY: -2 }),
  /* @__PURE__ */ jsx3("resistor", { name: "R4", resistance: "10k", footprint: "0402", pcbX: 12, pcbY: -10 }),
  /* @__PURE__ */ jsx3("trace", { from: ".J_BATT > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx3("trace", { from: ".J_BATT > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_LDO > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_LDO > .pin3", to: "net.VBAT" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_LDO > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_LDO > .pin5", to: "net.V33" }),
  /* @__PURE__ */ jsx3("trace", { from: ".C_LDO_IN > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx3("trace", { from: ".C_LDO_IN > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_MCU > .pin1", to: "net.V33" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_MCU > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".C_MCU > .pin1", to: "net.V33" }),
  /* @__PURE__ */ jsx3("trace", { from: ".C_MCU > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_IMU > .pin1", to: "net.V33" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_IMU > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".C_IMU > .pin1", to: "net.V33" }),
  /* @__PURE__ */ jsx3("trace", { from: ".C_IMU > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_MCU > .pin7", to: ".U_IMU > .pin3" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_MCU > .pin8", to: ".U_IMU > .pin4" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R_VB1 > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R_VB1 > .pin2", to: ".U_MCU > .pin9" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R_VB2 > .pin1", to: ".U_MCU > .pin9" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R_VB2 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R_CC1 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R_CC2 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_MCU > .pin3", to: ".Q1 > .gate" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q1 > .gate", to: ".R1 > .pin1" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R1 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q1 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q1 > .drain", to: ".D1 > .anode" }),
  /* @__PURE__ */ jsx3("trace", { from: ".D1 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_MCU > .pin4", to: ".Q2 > .gate" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q2 > .gate", to: ".R2 > .pin1" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R2 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q2 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q2 > .drain", to: ".D2 > .anode" }),
  /* @__PURE__ */ jsx3("trace", { from: ".D2 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_MCU > .pin5", to: ".Q3 > .gate" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q3 > .gate", to: ".R3 > .pin1" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R3 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q3 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q3 > .drain", to: ".D3 > .anode" }),
  /* @__PURE__ */ jsx3("trace", { from: ".D3 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx3("trace", { from: ".U_MCU > .pin6", to: ".Q4 > .gate" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q4 > .gate", to: ".R4 > .pin1" }),
  /* @__PURE__ */ jsx3("trace", { from: ".R4 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q4 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx3("trace", { from: ".Q4 > .drain", to: ".D4 > .anode" }),
  /* @__PURE__ */ jsx3("trace", { from: ".D4 > .cathode", to: "net.VBAT" })
] });

// src/circuits/Lv4Senior4LayerAIO.tsx
import { jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
var LV4_TSX_SOURCE = `// Lv.4 Senior Engineer \u2014 4-Layer High-Density AIO FC (SIG-GND-PWR-SIG \u2022 tscircuit TSX)
export const Lv4Senior4LayerAIO = () => (
  <board width="44mm" height="42mm" layers={4}>
    {/* L1: High-Speed MCU + Central Quiet IMU (ICM-42688-P) + LC Ferrite Bead Filter */}
    <chip name="U_MCU" footprint="soic16" pcbX={0} pcbY={-5} />
    <chip name="U_IMU" footprint="soic8" pcbX={0} pcbY={7} />
    <inductor name="FB_IMU" inductance="1uH" footprint="0402" pcbX={-7} pcbY={7} />
    <capacitor name="C_ANA" capacitance="10uF" footprint="0603" pcbX={-7} pcbY={3} />

    {/* 4x Corner Hot-Loop Minimized Stages: MOSFET + Flyback + 10uF HF Bypass + 22\u03A9 Gate Stopper */}
    <mosfet name="Q1" channelType="n" mosfetMode="enhancement" footprint="sot23" pcbX={-17} pcbY={15} />
    <diode name="D1" footprint="sod123" pcbX={-10} pcbY={15} />
    <capacitor name="C_HF1" capacitance="10uF" footprint="0603" pcbX={-17} pcbY={9} />
    <resistor name="RG1" resistance="22" footprint="0402" pcbX={-11} pcbY={9} />
    ... (Q2..Q4 with corner 10uF MLCC & 22\u03A9 gate stoppers + TVS ESD Protection)
  </board>
);`;
var Lv4Senior4LayerAIO = () => /* @__PURE__ */ jsxs4("board", { width: "44mm", height: "42mm", layers: 4, children: [
  /* @__PURE__ */ jsx4(
    "chip",
    {
      name: "U_MCU",
      footprint: "soic16",
      pcbX: 0,
      pcbY: -5,
      pinLabels: {
        pin1: "V33",
        pin2: "GND",
        pin3: "PWM1",
        pin4: "PWM2",
        pin5: "PWM3",
        pin6: "PWM4",
        pin7: "SDA",
        pin8: "SCL",
        pin9: "ADC_BAT",
        pin10: "USB_DP",
        pin11: "USB_DM",
        pin12: "LED",
        pin13: "NC1",
        pin14: "NC2",
        pin15: "NC3",
        pin16: "NC4"
      }
    }
  ),
  /* @__PURE__ */ jsx4(
    "chip",
    {
      name: "U_IMU",
      footprint: "soic8",
      pcbX: 0,
      pcbY: 7,
      pinLabels: {
        pin1: "VDD_ANA",
        pin2: "AGND",
        pin3: "SDA",
        pin4: "SCL",
        pin5: "INT",
        pin6: "AD0",
        pin7: "NC1",
        pin8: "NC2"
      }
    }
  ),
  /* @__PURE__ */ jsx4("inductor", { name: "FB_IMU", inductance: "1uH", footprint: "0402", pcbX: -7, pcbY: 7 }),
  /* @__PURE__ */ jsx4("capacitor", { name: "C_ANA", capacitance: "10uF", footprint: "0603", pcbX: -7, pcbY: 2 }),
  /* @__PURE__ */ jsx4("capacitor", { name: "C_MCU", capacitance: "100nF", footprint: "0402", pcbX: 7, pcbY: -5 }),
  /* @__PURE__ */ jsx4(
    "chip",
    {
      name: "U_LDO",
      footprint: "sot23_5",
      pcbX: -8,
      pcbY: -16,
      pinLabels: { pin1: "VIN", pin2: "GND", pin3: "EN", pin4: "NC", pin5: "VOUT" }
    }
  ),
  /* @__PURE__ */ jsx4(
    "chip",
    {
      name: "U_ESD",
      footprint: "sot23_5",
      pcbX: 1,
      pcbY: -16,
      pinLabels: { pin1: "IO1", pin2: "GND", pin3: "IO2", pin4: "VBUS", pin5: "NC" }
    }
  ),
  /* @__PURE__ */ jsx4(
    "pinheader",
    {
      name: "J_BATT",
      pinCount: 2,
      pitch: "2.0mm",
      pcbX: 10,
      pcbY: -16,
      pinLabels: { pin1: "VBAT", pin2: "GND" }
    }
  ),
  /* @__PURE__ */ jsx4("mosfet", { name: "Q1", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: -17, pcbY: 15 }),
  /* @__PURE__ */ jsx4("diode", { name: "D1", footprint: "sod123", pcbX: -10, pcbY: 15 }),
  /* @__PURE__ */ jsx4("capacitor", { name: "C_HF1", capacitance: "10uF", footprint: "0603", pcbX: -17, pcbY: 9 }),
  /* @__PURE__ */ jsx4("resistor", { name: "RG1", resistance: "22", footprint: "0402", pcbX: -11, pcbY: 9 }),
  /* @__PURE__ */ jsx4("mosfet", { name: "Q2", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: 17, pcbY: 15 }),
  /* @__PURE__ */ jsx4("diode", { name: "D2", footprint: "sod123", pcbX: 10, pcbY: 15 }),
  /* @__PURE__ */ jsx4("capacitor", { name: "C_HF2", capacitance: "10uF", footprint: "0603", pcbX: 17, pcbY: 9 }),
  /* @__PURE__ */ jsx4("resistor", { name: "RG2", resistance: "22", footprint: "0402", pcbX: 11, pcbY: 9 }),
  /* @__PURE__ */ jsx4("mosfet", { name: "Q3", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: -17, pcbY: -12 }),
  /* @__PURE__ */ jsx4("diode", { name: "D3", footprint: "sod123", pcbX: -17, pcbY: -5 }),
  /* @__PURE__ */ jsx4("capacitor", { name: "C_HF3", capacitance: "10uF", footprint: "0603", pcbX: -17, pcbY: 1 }),
  /* @__PURE__ */ jsx4("resistor", { name: "RG3", resistance: "22", footprint: "0402", pcbX: -12, pcbY: -8 }),
  /* @__PURE__ */ jsx4("mosfet", { name: "Q4", channelType: "n", mosfetMode: "enhancement", footprint: "sot23", pcbX: 17, pcbY: -12 }),
  /* @__PURE__ */ jsx4("diode", { name: "D4", footprint: "sod123", pcbX: 17, pcbY: -5 }),
  /* @__PURE__ */ jsx4("capacitor", { name: "C_HF4", capacitance: "10uF", footprint: "0603", pcbX: 17, pcbY: 1 }),
  /* @__PURE__ */ jsx4("resistor", { name: "RG4", resistance: "22", footprint: "0402", pcbX: 12, pcbY: -8 }),
  /* @__PURE__ */ jsx4("trace", { from: ".J_BATT > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".J_BATT > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_LDO > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_LDO > .pin3", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_LDO > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_LDO > .pin5", to: "net.V33_DIG" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin1", to: "net.V33_DIG" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_MCU > .pin1", to: "net.V33_DIG" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_MCU > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".FB_IMU > .pin1", to: "net.V33_DIG" }),
  /* @__PURE__ */ jsx4("trace", { from: ".FB_IMU > .pin2", to: "net.V33_ANA" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_IMU > .pin1", to: "net.V33_ANA" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_IMU > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_ANA > .pin1", to: "net.V33_ANA" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_ANA > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin10", to: ".U_ESD > .pin1" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin11", to: ".U_ESD > .pin3" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_ESD > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin7", to: ".U_IMU > .pin3" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin8", to: ".U_IMU > .pin4" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin3", to: ".RG1 > .pin1" }),
  /* @__PURE__ */ jsx4("trace", { from: ".RG1 > .pin2", to: ".Q1 > .gate" }),
  /* @__PURE__ */ jsx4("trace", { from: ".Q1 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".Q1 > .drain", to: ".D1 > .anode" }),
  /* @__PURE__ */ jsx4("trace", { from: ".D1 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_HF1 > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_HF1 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin4", to: ".RG2 > .pin1" }),
  /* @__PURE__ */ jsx4("trace", { from: ".RG2 > .pin2", to: ".Q2 > .gate" }),
  /* @__PURE__ */ jsx4("trace", { from: ".Q2 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".Q2 > .drain", to: ".D2 > .anode" }),
  /* @__PURE__ */ jsx4("trace", { from: ".D2 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_HF2 > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_HF2 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin5", to: ".RG3 > .pin1" }),
  /* @__PURE__ */ jsx4("trace", { from: ".RG3 > .pin2", to: ".Q3 > .gate" }),
  /* @__PURE__ */ jsx4("trace", { from: ".Q3 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".Q3 > .drain", to: ".D3 > .anode" }),
  /* @__PURE__ */ jsx4("trace", { from: ".D3 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_HF3 > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_HF3 > .pin2", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".U_MCU > .pin6", to: ".RG4 > .pin1" }),
  /* @__PURE__ */ jsx4("trace", { from: ".RG4 > .pin2", to: ".Q4 > .gate" }),
  /* @__PURE__ */ jsx4("trace", { from: ".Q4 > .source", to: "net.GND" }),
  /* @__PURE__ */ jsx4("trace", { from: ".Q4 > .drain", to: ".D4 > .anode" }),
  /* @__PURE__ */ jsx4("trace", { from: ".D4 > .cathode", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_HF4 > .pin1", to: "net.VBAT" }),
  /* @__PURE__ */ jsx4("trace", { from: ".C_HF4 > .pin2", to: "net.GND" })
] });

// scripts/compile-circuits.tsx
var BOARDS = [
  { level: 1, Component: Lv1BeginnerBoard, tsxSource: LV1_TSX_SOURCE },
  { level: 2, Component: Lv2IntermediateSmdBoard, tsxSource: LV2_TSX_SOURCE },
  { level: 3, Component: Lv3AdvancedIntegratedFC, tsxSource: LV3_TSX_SOURCE },
  { level: 4, Component: Lv4Senior4LayerAIO, tsxSource: LV4_TSX_SOURCE }
];
async function main() {
  const compiled = {};
  for (const b of BOARDS) {
    console.log(`[tscircuit] Compiling Lv.${b.level} TSX board...`);
    const circuit = new Circuit();
    circuit.add(React.createElement(b.Component));
    await circuit.renderUntilSettled();
    const circuitJson = circuit.getCircuitJson();
    const pcbSvg = convertCircuitJsonToPcbSvg(circuitJson, { width: 480, height: 480 });
    const schematicSvg = convertCircuitJsonToSchematicSvg(circuitJson, { width: 480, height: 480 });
    const assemblySvg = convertCircuitJsonToAssemblySvg(circuitJson, { width: 480, height: 480 });
    const stats = {
      components: circuitJson.filter((e) => e.type === "source_component").length,
      traces: circuitJson.filter((e) => e.type === "pcb_trace").length,
      pads: circuitJson.filter((e) => e.type === "pcb_smtpad" || e.type === "pcb_plated_hole").length,
      vias: circuitJson.filter((e) => e.type === "pcb_via").length,
      errors: circuitJson.filter((e) => typeof e.type === "string" && e.type.includes("error")).length
    };
    console.log(
      `[tscircuit] Lv.${b.level} OK -> ${stats.components} parts, ${stats.traces} traces, ${stats.pads} pads, ${stats.vias} vias`
    );
    compiled[b.level] = {
      level: b.level,
      circuitJson,
      pcbSvg,
      schematicSvg,
      assemblySvg,
      tsxSource: b.tsxSource,
      stats
    };
  }
  const outPath = path.resolve("src/circuits/compiledBoards.json");
  fs.writeFileSync(outPath, JSON.stringify(compiled), "utf-8");
  console.log(`[tscircuit] Wrote compiled Circuit JSON & SVGs -> ${outPath}`);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
