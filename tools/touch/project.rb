# Writes an Xcode project with nothing but TouchTest in it: ruby project.rb <folder>. Needs the gem xcodeproj.
require 'xcodeproj'
project = Xcodeproj::Project.new(File.join(ARGV[0], 'Touch.xcodeproj'))
test = project.new_target(:ui_test_bundle, 'Touch', :ios, '17.0')
test.add_file_references([project.new_file(File.join(__dir__, 'TouchTest.swift'))])
test.build_configurations.each do |c|
  c.build_settings.merge!('PRODUCT_BUNDLE_IDENTIFIER' => 'io.github.xiud.touch', 'GENERATE_INFOPLIST_FILE' => 'YES',
                          'CODE_SIGN_IDENTITY' => '-', 'SWIFT_VERSION' => '5.0', 'TARGETED_DEVICE_FAMILY' => '1')
end
scheme = Xcodeproj::XCScheme.new
scheme.add_test_target(test)
scheme.save_as(project.path, 'Touch')
project.save
