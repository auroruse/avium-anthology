// Finds the face in each picture named (scripts/pictures.mjs uses it to frame profile pictures alike). macOS only: it
// is Apple's own face finder. For every file it prints one line of JSON: the picture's size and the largest face in it,
// measured in pixels from the top left, or no face where it finds none.
//
//   swift scripts/faces.swift <picture> [<picture> ...]
import Foundation
import Vision
import ImageIO

for file in CommandLine.arguments.dropFirst() {
  let url = URL(fileURLWithPath: file)
  var line: [String: Any] = ["file": file]
  if let source = CGImageSourceCreateWithURL(url as CFURL, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, nil) {
    let w = Double(image.width), h = Double(image.height)
    line["w"] = image.width
    line["h"] = image.height
    let request = VNDetectFaceRectanglesRequest()
    try? VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    if let face = (request.results ?? []).max(by: { $0.boundingBox.width * $0.boundingBox.height < $1.boundingBox.width * $1.boundingBox.height }) {
      let b = face.boundingBox
      line["face"] = ["x": b.minX * w, "y": (1 - b.maxY) * h, "w": b.width * w, "h": b.height * h]
    }
  }
  if let data = try? JSONSerialization.data(withJSONObject: line), let text = String(data: data, encoding: .utf8) { print(text) }
}
