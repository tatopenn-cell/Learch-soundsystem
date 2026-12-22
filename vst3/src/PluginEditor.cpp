#include "PluginEditor.h"

LerchAudioEditor::LerchAudioEditor(LerchAudioProcessor& p) : AudioProcessorEditor(&p), proc(p) {
    const char* ids[8]   = { "r", "s_re", "s_im", "a_re", "a_im", "cutoff", "reso", "gain" };
    const char* names[8] = { "RADIUS |Z|", "RE(S)", "IM(S)", "RE(A)", "IM(A)", "CUTOFF HZ", "RESONANCE", "MASTER" };

    for (int i = 0; i < 8; ++i) {
        auto& k = knobs[i];
        k.slider.setSliderStyle(juce::Slider::RotaryHorizontalVerticalDrag);
        k.slider.setTextBoxStyle(juce::Slider::TextBoxBelow, false, 64, 18);
        k.slider.setColour(juce::Slider::rotarySliderFillColourId, juce::Colour(0xff22c55e));
        k.slider.setColour(juce::Slider::thumbColourId, juce::Colour(0xfffbbf24));
        addAndMakeVisible(k.slider);

        k.label.setText(names[i], juce::dontSendNotification);
        k.label.setJustificationType(juce::Justification::centred);
        k.label.setColour(juce::Label::textColourId, juce::Colour(0xffd4d4d8));
        addAndMakeVisible(k.label);

        k.att = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(proc.apvts, ids[i], k.slider);
    }
    setSize(680, 260);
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
    auto area = getLocalBounds().reduced(24, 44);
    int w = area.getWidth() / 4, h = area.getHeight() / 2;
    for (int i = 0; i < 8; ++i) {
        auto cell = area.withX(area.getX() + (i % 4) * w).withY(area.getY() + (i / 4) * h).withWidth(w).withHeight(h);
        knobs[i].label.setBounds(cell.removeFromTop(20));
        knobs[i].slider.setBounds(cell.reduced(6));
    }
}
