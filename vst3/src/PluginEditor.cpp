#include "PluginEditor.h"

namespace {
constexpr int COLS = 8, CELL_W = 104, CELL_H = 92, TOP = 74;
}

LerchAudioEditor::LerchAudioEditor(LerchAudioProcessor& p) : AudioProcessorEditor(&p), proc(p) {
    // four rows of eight knobs: oscillator and filter, envelopes and echo, effect
    const char* ids[] = { "r", "s_re", "s_im", "a_re", "a_im", "cutoff", "reso", "gain",
                          "attack", "decay", "sustain", "release", "egamt", "egdec", "echotime", "echofb",
                          "fxdepth", "fxk", "fxa", "fxb1", "fxb2", "fxga", "fxgb", "fxgc",
                          "echohp" };
    const char* names[] = { "RADIUS |Z|", "RE(S)", "IM(S)", "RE(A)", "IM(A)", "CUTOFF HZ", "RESONANCE", "MASTER",
                            "ATTACK", "DECAY", "SUSTAIN", "RELEASE", "EG CUTOFF", "EG DECAY", "ECHO TIME", "FEEDBACK",
                            "FX DEPTH", "FX K", "1F2 ALPHA", "1F2 BETA1", "1F2 BETA2", "2F1 A", "2F1 B", "2F1 C",
                            "ECHO HI-PASS" };

    for (size_t i = 0; i < std::size(ids); ++i) {
        auto k = std::make_unique<Knob>();
        k->slider.setSliderStyle(juce::Slider::RotaryHorizontalVerticalDrag);
        k->slider.setTextBoxStyle(juce::Slider::TextBoxBelow, false, 64, 16);
        k->slider.setColour(juce::Slider::rotarySliderFillColourId, juce::Colour(0xff22c55e));
        k->slider.setColour(juce::Slider::thumbColourId, juce::Colour(0xfffbbf24));
        addAndMakeVisible(k->slider);

        k->label.setText(names[i], juce::dontSendNotification);
        k->label.setJustificationType(juce::Justification::centred);
        k->label.setColour(juce::Label::textColourId, juce::Colour(0xffd4d4d8));
        addAndMakeVisible(k->label);

        k->att = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(proc.apvts, ids[i], k->slider);
        knobs.push_back(std::move(k));
    }

    const char* labels[4] = { "303 SAW", "SQUELCH", "RUBBER", "SCREAM" };
    for (size_t i = 0; i < presets.size(); ++i) {
        presets[i].setButtonText(labels[i]);
        addAndMakeVisible(presets[i]);
    }
    presets[0].onClick = [this] { preset(3000.0f, 3.0f, 0.25f, 0.65f, 1.0f, 0.30f, 0.6f); };
    presets[1].onClick = [this] { preset(2500.0f, 4.0f, 0.15f, 0.80f, 1.0f, 0.20f, 0.4f); };
    presets[2].onClick = [this] { preset(1200.0f, 2.0f, 0.35f, 0.55f, 1.3f, 0.40f, 0.8f); };
    presets[3].onClick = [this] { preset(6000.0f, 3.0f, 0.60f, 0.85f, 0.8f, 0.60f, 0.8f); };

    fxType.addItem("1F2", 1);
    fxType.addItem("2F1", 2);
    addAndMakeVisible(fxType);
    fxTypeAtt = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(proc.apvts, "fxtype", fxType);

    setSize(24 * 2 + COLS * CELL_W, TOP + 4 * CELL_H + 12);
}

void LerchAudioEditor::set(const char* id, float value) {
    if (auto* p = proc.apvts.getParameter(id)) {
        p->beginChangeGesture();
        p->setValueNotifyingHost(p->convertTo0to1(value));
        p->endChangeGesture();
    }
}

// a sawtooth (harmonic k close to 1/k: s near 1, a = 1), a resonant cut that every note opens and closes, short amplitude
void LerchAudioEditor::preset(float cutoff, float egAmt, float egDec, float reso, float sRe, float decay, float sustain) {
    set("r", 0.985f); set("s_re", sRe); set("s_im", 0.0f); set("a_re", 1.0f); set("a_im", 0.0f);
    set("cutoff", cutoff); set("egamt", egAmt); set("egdec", egDec); set("reso", reso);
    set("attack", 0.003f); set("decay", decay); set("sustain", sustain); set("release", 0.02f);
}

void LerchAudioEditor::paint(juce::Graphics& g) {
    g.fillAll(juce::Colour(0xff121214));
    g.setColour(juce::Colour(0xff4a2c18));
    g.fillRect(0, 0, 12, getHeight());
    g.fillRect(getWidth() - 12, 0, 12, getHeight());
    g.setColour(juce::Colour(0xfff4f4f5));
    g.setFont(juce::FontOptions(18.0f, juce::Font::bold));
    g.drawText("LERCH-SOUNDSYSTEM VST3  |  ANALYTIC COMPLEX SYNTH", 24, 10, getWidth() - 48, 26, juce::Justification::centredLeft);
}

void LerchAudioEditor::resized() {
    for (size_t i = 0; i < presets.size(); ++i) presets[i].setBounds(24 + static_cast<int>(i) * 92, 42, 86, 24);
    fxType.setBounds(24 + 4 * 92 + 24, 42, 90, 24);
    for (size_t i = 0; i < knobs.size(); ++i) {
        const int n = static_cast<int>(i);
        juce::Rectangle<int> cell(24 + (n % COLS) * CELL_W, TOP + (n / COLS) * CELL_H, CELL_W, CELL_H);
        knobs[i]->label.setBounds(cell.removeFromTop(16));
        knobs[i]->slider.setBounds(cell.reduced(4, 0));
    }
}
