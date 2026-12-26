#pragma once
#include <juce_gui_basics/juce_gui_basics.h>
#include <memory>
#include <vector>
#include "PluginProcessor.h"

class LerchAudioEditor : public juce::AudioProcessorEditor {
public:
    explicit LerchAudioEditor(LerchAudioProcessor&);
    void paint(juce::Graphics&) override;
    void resized() override;

private:
    void preset(float cutoff, float egAmt, float egDec, float reso, float sRe, float decay, float sustain);
    void set(const char* id, float value);

    LerchAudioProcessor& proc;
    struct Knob {
        juce::Slider slider;
        juce::Label label;
        std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
    };
    std::vector<std::unique_ptr<Knob>> knobs;
    std::array<juce::TextButton, 4> presets;
    juce::ComboBox fxType;
    std::unique_ptr<juce::AudioProcessorValueTreeState::ComboBoxAttachment> fxTypeAtt;
};
